"""A login token counts only if Supabase confirms it. Run from backend/: python -m unittest discover tests"""
import base64
import json
import unittest
from unittest.mock import Mock, patch

import requests
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.auth.middleware import AuthMiddleware

app = FastAPI()
app.add_middleware(AuthMiddleware)


@app.get("/api/users/me")
def me(request: Request):
    return {"sub": request.state.user["sub"]}


def forged_token(user_id):
    def part(data):
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")
    return f"{part({'alg': 'HS256', 'typ': 'JWT'})}.{part({'sub': user_id})}.c2lnbmF0dXJl"


class AuthMiddlewareTest(unittest.TestCase):
    def call(self, header=None, **supabase):
        with patch("app.auth.middleware.requests.get", **supabase):
            return TestClient(app).get("/api/users/me", headers={"Authorization": header} if header else {})

    def test_forged_token_is_refused(self):
        r = self.call(f"Bearer {forged_token('admin-id')}", return_value=Mock(status_code=403))
        self.assertEqual(r.status_code, 401)

    def test_forged_token_is_refused_when_supabase_is_down(self):
        for failure in ({"side_effect": requests.exceptions.ConnectionError()},
                        {"return_value": Mock(status_code=503)}):
            r = self.call(f"Bearer {forged_token('admin-id')}", **failure)
            self.assertEqual(r.status_code, 503)

    def test_missing_or_malformed_header_is_refused(self):
        for header in (None, "Bearer", "Basic abc"):
            self.assertEqual(self.call(header).status_code, 401)

    def test_events_need_a_login(self):
        with patch("app.auth.middleware.requests.get"):
            for path in ("/api/events/", "/api/events/123", "/api/events/123/resources"):
                self.assertEqual(TestClient(app).get(path).status_code, 401)

    def test_confirmed_token_is_accepted(self):
        ok = Mock(status_code=200, json=lambda: {"id": "user-1", "sub": "someone-else"})
        r = self.call("Bearer good", return_value=ok)
        self.assertEqual((r.status_code, r.json()), (200, {"sub": "user-1"}))


if __name__ == "__main__":
    unittest.main()
