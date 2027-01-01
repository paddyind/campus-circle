"""Who may use what before the school approves, and when the admin can approve."""
import unittest
from datetime import date
from unittest.mock import Mock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.middleware.base import BaseHTTPMiddleware

from app.auth.tenant_middleware import TenantMiddleware
from app.core.accounts import create_or_confirm_account
from app.core.membership import CODE_LETTERS, age_on, blockers, clean_join_code, may_use, new_join_code

CHILD_ID = "aaaaaaaa-0000-4000-8000-000000000001"


def years_ago(n):
    today = date.today()
    return date(today.year - n, 1, 1)


class GateTest(unittest.TestCase):
    def test_waiting_people_reach_only_their_application(self):
        for status in ("pending", "more_info"):
            self.assertTrue(may_use("GET", "/api/users/me", status))
            self.assertTrue(may_use("POST", "/api/users/me/children", status))
            self.assertTrue(may_use("PUT", f"/api/users/me/children/{CHILD_ID}", status))
            for method, path in (("GET", "/api/events/"), ("GET", "/api/users/me/events"), ("GET", "/api/admin/users"),
                                 ("GET", "/api/approvals/"), ("POST", f"/api/users/events/{CHILD_ID}/register"),
                                 ("DELETE", "/api/users/me/children"), ("GET", "/api/users/me/../../events"), ("GET", "/something/new")):
                self.assertFalse(may_use(method, path, status), path)

    def test_declined_and_unknown_people_can_only_look(self):
        for status in ("declined", None, "nonsense"):
            self.assertTrue(may_use("GET", "/api/users/me/application", status))
            self.assertFalse(may_use("POST", "/api/users/me/application", status))
            self.assertFalse(may_use("GET", "/api/events/", status))

    def call(self, row=None, super_admin=False, error=None):
        app = FastAPI()

        @app.get("/api/events/")
        def events():
            return []

        async def sign_in(request, call_next):
            request.state.user = {"sub": "u"}
            return await call_next(request)

        app.add_middleware(TenantMiddleware)
        app.add_middleware(BaseHTTPMiddleware, dispatch=sign_in)
        with patch("app.auth.tenant_middleware.resolve_tenant", return_value=None), \
                patch("app.auth.tenant_middleware.execute_query_one", return_value=row, side_effect=error), \
                patch("app.auth.tenant_middleware.is_super_admin", return_value=super_admin):
            return TestClient(app).get("/api/events/").status_code

    def test_middleware(self):
        self.assertEqual(self.call({"approval_status": "approved"}), 200)
        self.assertEqual(self.call({"approval_status": "pending"}), 403)
        self.assertEqual(self.call({"approval_status": "declined"}), 403)
        self.assertEqual(self.call(None), 403)
        self.assertEqual(self.call(None, super_admin=True), 200)

    def test_closed_when_the_database_cannot_answer(self):
        self.assertEqual(self.call(error=RuntimeError("down")), 503)


class ApprovalRulesTest(unittest.TestCase):
    def test_age(self):
        self.assertEqual(age_on(date(2010, 6, 15), date(2028, 6, 14)), 17)
        self.assertEqual(age_on(date(2010, 6, 15), date(2028, 6, 15)), 18)

    def test_student_under_18_needs_an_approved_parent_who_agreed(self):
        teen = {"role": "student", "dob": years_ago(16)}
        self.assertTrue(blockers("user", teen))
        self.assertTrue(blockers("user", {**teen, "parent_consent": "refused", "parent_approved": True}))
        self.assertTrue(blockers("user", {**teen, "parent_consent": "given", "parent_approved": False}))
        self.assertFalse(blockers("user", {**teen, "parent_consent": "given", "parent_approved": True}))

    def test_others(self):
        self.assertFalse(blockers("user", {"role": "student", "dob": years_ago(20)}))
        self.assertTrue(blockers("user", {"role": "student", "dob": None}))
        self.assertFalse(blockers("user", {"role": "parent"}))
        self.assertTrue(blockers("child", {"dob": years_ago(9), "parent_approved": False}))
        self.assertFalse(blockers("child", {"dob": years_ago(9), "parent_approved": True}))

    def test_join_code(self):
        code = new_join_code()
        self.assertEqual(len(code), 8)
        self.assertLessEqual(set(code), set(CODE_LETTERS))
        self.assertEqual(clean_join_code(f" {code[:4].lower()}-{code[4:]} "), code)
        self.assertEqual(clean_join_code(None), "")


class ExistingAccountTest(unittest.TestCase):
    TAKEN = Mock(status_code=422, json=lambda: {"error_code": "email_exists"})

    def sign_up(self, login):
        with patch("app.core.accounts.requests.post", side_effect=[self.TAKEN, login]), \
                patch("app.core.attempts._take", return_value=0), patch("app.core.attempts._forget"):
            return create_or_confirm_account("someone@example.com", "password", "Some One", "192.0.2.1")

    def test_needs_the_right_password(self):
        with self.assertRaises(HTTPException) as e:
            self.sign_up(Mock(status_code=400))
        self.assertEqual(e.exception.status_code, 400)
        self.assertEqual(self.sign_up(Mock(status_code=200, json=lambda: {"user": {"id": "their-id"}})), "their-id")


if __name__ == "__main__":
    unittest.main()
