"""Connections are reused, but never when old, broken or in the middle of something."""
import unittest
from unittest.mock import Mock, patch

import psycopg2

from app.core import database


class ConnectionReuseTest(unittest.TestCase):
    def setUp(self):
        database._idle.clear()
        self.addCleanup(database._idle.clear)
        patcher = patch("app.core.database.psycopg2.connect", side_effect=lambda **_: Mock(closed=0))
        self.connect = patcher.start()
        self.addCleanup(patcher.stop)

    def use(self):
        with database.get_db_connection() as conn:
            return conn

    def test_reused_after_rollback(self):
        first = self.use()
        first.rollback.assert_called_once()
        self.assertIs(self.use(), first)

    def test_two_at_once_are_different(self):
        with database.get_db_connection() as a, database.get_db_connection() as b:
            self.assertIsNot(a, b)

    def test_old_connection_is_closed(self):
        first = self.use()
        with patch("app.core.database.time.time", return_value=database.time.time() + 3600):
            self.assertIsNot(self.use(), first)
        first.close.assert_called_once()

    def test_broken_connection_is_not_reused(self):
        with database.get_db_connection() as first:
            first.closed = 2
        self.assertIsNot(self.use(), first)

        with database.get_db_connection() as second:
            second.rollback.side_effect = psycopg2.OperationalError()
            second.close.side_effect = lambda: setattr(second, "closed", 1)
        self.assertIsNot(self.use(), second)


if __name__ == "__main__":
    unittest.main()
