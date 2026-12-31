import unittest
from datetime import date
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from database_migrations import upgrade_database
from models import Base, Project


class MigrationTests(unittest.TestCase):
    def test_new_database_reaches_head(self):
        engine = create_engine("sqlite://")
        try:
            upgrade_database(engine)
            self.assertTrue({"projects", "tasks", "notifications", "alembic_version"}.issubset(inspect(engine).get_table_names()))
            upgrade_database(engine)
            with engine.connect() as connection:
                self.assertEqual(connection.execute(text("SELECT version_num FROM alembic_version")).scalar(), "0002_accounts")
        finally:
            engine.dispose()

    def test_existing_workspace_is_preserved(self):
        engine = create_engine("sqlite://")
        try:
            config = Config(str(Path(__file__).with_name("alembic.ini")))
            with engine.begin() as connection:
                config.attributes["connection"] = connection
                command.upgrade(config, "0001_workspace")
                connection.execute(text("""INSERT INTO projects
                    (id, name, description, start, deadline, priority, category, archived)
                    VALUES ('legacy', 'Existing project', '', '2026-01-01', '2026-01-20', 'Medium', 'Software', 0)"""))
            upgrade_database(engine)
            with Session(engine) as session:
                self.assertEqual(session.query(Project).one().name, "Existing project")
                self.assertIsNone(session.query(Project).one().user_id)
        finally:
            engine.dispose()
