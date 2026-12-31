"""Run versioned schema migrations before opening the workspace."""

from pathlib import Path

from alembic import command
from alembic.config import Config


def upgrade_database(engine):
    config = Config(str(Path(__file__).with_name("alembic.ini")))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
