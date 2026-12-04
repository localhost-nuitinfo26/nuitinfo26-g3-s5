from flask import g
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker

from .models import Base


def init_database(app):
    url = app.config["DATABASE_URL"]
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    options = {"pool_pre_ping": True}
    if url.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False, "timeout": 10}
    engine = create_engine(url, **options)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def configure_sqlite(connection, record):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=10000")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()
    app.extensions["db_engine"] = engine
    app.extensions["db_session"] = sessionmaker(engine, expire_on_commit=False)
    if app.config["AUTO_CREATE_SCHEMA"]:
        Base.metadata.create_all(engine)
    if engine.dialect.name == 'sqlite' and inspect(engine).has_table('audit_logs'):
        with engine.begin() as connection:
            for operation in ('UPDATE', 'DELETE'):
                connection.execute(text(
                    f"CREATE TRIGGER IF NOT EXISTS audit_logs_no_{operation.lower()} "
                    f"BEFORE {operation} ON audit_logs BEGIN "
                    "SELECT RAISE(ABORT, 'Audit history is append-only'); END"
                ))

    @app.before_request
    def open_session():
        g.db = app.extensions["db_session"]()

    @app.teardown_request
    def close_session(error):
        session = g.pop("db", None)
        if session:
            session.close()
