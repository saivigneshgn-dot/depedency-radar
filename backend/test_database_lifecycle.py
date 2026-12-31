import unittest
from unittest.mock import patch

from models import database


class DatabaseLifecycleTests(unittest.TestCase):
    @patch("database_migrations.upgrade_database")
    @patch("models.create_engine")
    def test_server_database_releases_migration_connection(self, create_engine, upgrade):
        engine, _ = database("postgresql+psycopg://example/workspace")
        upgrade.assert_called_once_with(engine)
        engine.dispose.assert_called_once_with()

    @patch("database_migrations.upgrade_database")
    @patch("models.create_engine")
    def test_sqlite_memory_keeps_migration_connection(self, create_engine, upgrade):
        engine, _ = database("sqlite://")
        upgrade.assert_called_once_with(engine)
        engine.dispose.assert_not_called()
