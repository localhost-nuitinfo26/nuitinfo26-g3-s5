"""Application factory and operational CLI."""
import os
from pathlib import Path

import click
from flask import Flask, g, jsonify, render_template, send_from_directory
from flask_cors import CORS
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.schema import CreateIndex, CreateTable
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm.exc import StaleDataError
from werkzeug.exceptions import HTTPException
from werkzeug.security import generate_password_hash

from .database import init_database
from .errors import DomainError
from .models import AuditLog, AuthSession, Base, Role, Status, User
from .routes import api
from .schemas import EmployeeData
from .seed import seed_database
from .workflow_engine import WorkflowEngine


def env_bool(name, default):
    return os.environ.get(name, str(default)).lower() in {"1", "true", "yes"}


def create_app(config=None):
    instance = Path(os.environ.get("IAM_INSTANCE_PATH", Path(__file__).resolve().parent.parent / "instance")).resolve()
    app = Flask(__name__, instance_path=str(instance))
    instance.mkdir(parents=True, exist_ok=True)
    app.config.from_mapping(
        DATABASE_URL=os.environ.get("DATABASE_URL", f"sqlite:///{(instance / 'iam.db').as_posix()}"),
        DEMO_MODE=env_bool("DEMO_MODE", True),
        AUTO_CREATE_SCHEMA=env_bool("AUTO_CREATE_SCHEMA", True),
        SEED_DEMO=env_bool("SEED_DEMO", True),
        DEMO_PASSWORD=os.environ.get("DEMO_PASSWORD"),
        FRONTEND_ENABLED=env_bool("FRONTEND_ENABLED", True),
        CORS_ORIGINS=[o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()],
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config:
        app.config.update(config)
    init_database(app)
    if app.config["DEMO_MODE"] and app.config["SEED_DEMO"]:
        seed_database(app)
    if app.config["CORS_ORIGINS"]:
        if "*" in app.config["CORS_ORIGINS"]:
            raise ValueError("CORS_ORIGINS must contain explicit origins")
        CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
             allow_headers=["Content-Type", "Authorization"], supports_credentials=False)
    app.register_blueprint(api)

    @app.get("/")
    def dashboard():
        if app.config["FRONTEND_ENABLED"] and (frontend_dist / "index.html").is_file():
            return send_from_directory(frontend_dist, 'index.html')
        return render_template("index.html", demo_mode=app.config["DEMO_MODE"])

    frontend_dist = Path(__file__).resolve().parent.parent / 'frontend' / 'dist'

    @app.get('/assets/<path:filename>')
    def frontend_assets(filename):
        return send_from_directory(frontend_dist / 'assets', filename)

    @app.get('/images/<path:filename>')
    def brand_assets(filename):
        return send_from_directory(Path(__file__).resolve().parent / 'static' / 'images', filename,
                                   mimetype='image/webp' if filename.endswith('.webp') else None)

    def error_response(message, status, code, details=None):
        if "db" in g:
            g.db.rollback()
        payload = {"error": {"code": code, "message": message}}
        if details is not None:
            payload["error"]["details"] = details
        response = jsonify(payload)
        response.status_code = status
        if status == 401:
            response.headers["WWW-Authenticate"] = "Bearer"
        if status == 429:
            response.headers["Retry-After"] = "900"
        return response

    @app.errorhandler(DomainError)
    def domain_error(error):
        return error_response(str(error), error.status, error.code)

    @app.errorhandler(ValidationError)
    def validation_error(error):
        # Never echo supplied values (especially passwords) back to the caller.
        details = [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]}
                   for e in error.errors(include_input=False, include_context=False)]
        return error_response("Invalid request", 400, "validation_error", details)

    @app.errorhandler(IntegrityError)
    def integrity_error(error):
        return error_response("Data conflicts with an existing record or constraint", 400, "integrity_error")

    @app.errorhandler(StaleDataError)
    def stale_error(error):
        return error_response("Record changed concurrently; reload and retry", 409, "concurrent_update")

    @app.errorhandler(OperationalError)
    def database_error(error):
        app.logger.error("Database unavailable: %s", type(error).__name__)
        return error_response("Database temporarily unavailable", 503, "database_unavailable")

    @app.errorhandler(HTTPException)
    def http_error(error):
        return error_response(error.description, 400 if error.code == 415 else error.code, "http_error")

    @app.errorhandler(Exception)
    def unexpected_error(error):
        app.logger.error("Unhandled application error: %s", type(error).__name__)
        return error_response("Internal server error", 500, "internal_error")

    @app.after_request
    def headers(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
            "base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        )
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    @app.cli.command("init-db")
    def init_db():
        """Create the initial schema (does not migrate existing tables)."""
        Base.metadata.create_all(app.extensions["db_engine"])
        click.echo("Schema initialized.")

    @app.cli.command("send-reminders")
    def send_reminders():
        """Process scheduled departures and due mailbox reminders; safe to repeat."""
        with app.extensions["db_session"]() as db:
            try:
                workflow = WorkflowEngine(db)
                departures = workflow.process_scheduled_offboardings()
                reminders = workflow.trigger_closure_reminders()
                db.commit()
            except (StaleDataError, OperationalError) as error:
                db.rollback()
                raise click.ClickException("Concurrent update or database busy; retry this job.") from error
            click.echo(f"Departures processed: {len(departures)}; reminders sent for {len(reminders)} user(s).")

    @app.cli.command("migrate-rejected-status")
    def migrate_rejected_status():
        """Add REJECTED to the SQLite status constraint without changing existing data."""
        engine = app.extensions["db_engine"]
        if engine.dialect.name != "sqlite":
            raise click.ClickException("This migration currently supports SQLite only.")
        users_table = User.__table__
        with engine.connect() as connection:
            definition = connection.exec_driver_sql(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'"
            ).scalar_one_or_none()
            if definition is None:
                raise click.ClickException("The users table does not exist; initialize the schema first.")
            if "'REJECTED'" in definition:
                click.echo("REJECTED status is already supported.")
                return
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()
            try:
                connection.exec_driver_sql("BEGIN IMMEDIATE")
                create_sql = str(CreateTable(users_table).compile(engine)).replace(
                    "CREATE TABLE users", "CREATE TABLE users_status_migration", 1
                )
                connection.exec_driver_sql(create_sql)
                columns = ", ".join(column.name for column in users_table.columns)
                connection.exec_driver_sql(
                    f"INSERT INTO users_status_migration ({columns}) SELECT {columns} FROM users"
                )
                connection.exec_driver_sql("DROP TABLE users")
                connection.exec_driver_sql("ALTER TABLE users_status_migration RENAME TO users")
                for index in users_table.indexes:
                    connection.exec_driver_sql(str(CreateIndex(index).compile(engine)))
                violations = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise click.ClickException("Migration would leave invalid foreign-key references.")
                connection.commit()
            except Exception:
                connection.rollback()
                raise
            finally:
                connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                connection.commit()
        click.echo("REJECTED status migration complete.")

    @app.cli.command("create-staff")
    @click.option("--email", required=True)
    @click.option("--name", required=True)
    @click.option("--role", type=click.Choice(["HR", "IT", "MANAGER"]), required=True)
    @click.option("--timezone", "zone", default="UTC")
    @click.option("--language", type=click.Choice(["FR", "EN"]), default="EN")
    @click.password_option()
    def create_staff(email, name, role, zone, language, password):
        """Provision a trusted operator through a local administration channel."""
        from .models import utcnow
        try:
            validated = EmployeeData(full_name=name, email=email, timezone=zone,
                                     preferred_language=language, manager_id=1, start_date=utcnow())
        except ValidationError as error:
            raise click.ClickException("Invalid name, email or timezone") from error
        if len(password) < 12 or len(password) > 1024:
            raise click.ClickException("Password must contain 12 to 1024 characters")
        with app.extensions["db_session"]() as db:
            if db.scalar(select(User.id).where(User.email == validated.email)):
                raise click.ClickException("Email already exists")
            user = User(email=str(validated.email), full_name=validated.full_name, role=Role(role),
                        timezone=zone, preferred_language=language, status=Status.ACTIVE,
                        password_hash=generate_password_hash(password))
            db.add(user)
            db.flush()
            db.add(AuditLog(target_user_id=user.id, actor_role="SYSTEM", action="STAFF_CREATED",
                            new_status=Status.ACTIVE.value, comment="Local administrator CLI"))
            db.commit()
            click.echo(f"Created user {user.id}.")

    @app.cli.command("set-password")
    @click.argument("email")
    @click.password_option()
    def set_password(email, password):
        """Set a user's password and revoke existing sessions."""
        if not 12 <= len(password) <= 1024:
            raise click.ClickException("Password must contain 12 to 1024 characters")
        with app.extensions["db_session"]() as db:
            user = db.scalar(select(User).where(User.email == email.lower()))
            if not user:
                raise click.ClickException("User not found")
            user.password_hash = generate_password_hash(password)
            db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
            db.add(AuditLog(target_user_id=user.id, actor_role="SYSTEM", action="PASSWORD_RESET",
                            previous_status=user.status.value, new_status=user.status.value,
                            comment="Local administrator CLI"))
            db.commit()
            click.echo("Password updated; sessions revoked.")

    return app


if __name__ == "__main__":
    from waitress import serve
    serve(create_app(), host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "5000")))
