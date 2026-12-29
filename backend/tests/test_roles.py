"""Sign-up data is written by the user, so it must never grant a privileged role."""
import unittest

from app.auth.roles import self_signup_role


class SelfSignupRoleTest(unittest.TestCase):
    def test_open_roles_are_kept(self):
        self.assertEqual(self_signup_role({"role": "parent"}), "parent")
        self.assertEqual(self_signup_role({"role": "student"}), "student")

    def test_anything_else_becomes_student(self):
        for metadata in (None, {}, {"role": "admin"}, {"role": "event_organizer"}, {"role": "Admin"}, {"role": ["admin"]}):
            self.assertEqual(self_signup_role(metadata), "student")


if __name__ == "__main__":
    unittest.main()
