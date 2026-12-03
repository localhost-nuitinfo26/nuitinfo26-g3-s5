from flask import g
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from .models import Base


def init_database(app):
    url = app.config["DATABASE_URL"]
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

    @app.before_request
    def open_session():
        g.db = app.extensions["db_session"]()

    @app.teardown_request
    def close_session(error):
        session = g.pop("db", None)
        if session:
            session.close()
