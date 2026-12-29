"""Events and their files are only for people of the school."""
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.api.events import _can_access_resource
from app.auth.roles import require_school_member

USER = {"sub": "user-1", "role": "authenticated"}  # what Supabase returns for everyone


class SchoolMemberTest(unittest.TestCase):
    def check(self, row, super_admin=False):
        with patch("app.auth.roles.is_super_admin", return_value=super_admin), \
                patch("app.auth.roles.execute_query_one", return_value=row):
            return require_school_member(USER)

    def test_member_gets_role_from_the_school(self):
        self.assertEqual(self.check({"role": "parent"}), "parent")

    def test_super_admin_is_admin_everywhere(self):
        self.assertEqual(self.check(None, super_admin=True), "admin")

    def test_outsider_is_refused(self):
        with self.assertRaises(HTTPException) as e:
            self.check(None)
        self.assertEqual(e.exception.status_code, 403)


class EventFileAccessTest(unittest.TestCase):
    def can(self, visibility, role, registered=False):
        with patch("app.api.events._user_is_registered", return_value=registered):
            return _can_access_resource({"visibility": visibility, "event_id": "e"}, USER, role)

    def test_who_can_open_what(self):
        self.assertTrue(self.can("public", "student"))
        self.assertFalse(self.can("participants", "parent"))
        self.assertTrue(self.can("participants", "parent", registered=True))
        self.assertFalse(self.can("private", "parent", registered=True))
        for visibility in ("public", "participants", "private"):
            self.assertTrue(self.can(visibility, "admin"))


if __name__ == "__main__":
    unittest.main()
