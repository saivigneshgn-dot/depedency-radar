"""Run versioned schema migrations before opening the workspace."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import text


def upgrade_database(engine):
    config = Config(str(Path(__file__).with_name("alembic.ini")))
    with engine.begin() as connection:
        if connection.dialect.name == "postgresql":
            # Serialize migrations across concurrent serverless cold starts.
            connection.execute(text("SELECT pg_advisory_xact_lock(731904228)"))
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
