"""Stand-in for Supabase sign-in, only for filming the demo videos. Any password works. Never use it for real."""
import json
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Made-up people; ids match seed.sql
PEOPLE = {
    "meera@example.com": "aaaaaaaa-0000-4000-8000-000000000001",
    "priya@example.com": "aaaaaaaa-0000-4000-8000-000000000002",
    "kiran@example.com": "aaaaaaaa-0000-4000-8000-000000000003",  # parent at Demo-BHIS
    "zoya@example.com": "aaaaaaaa-0000-4000-8000-000000000004",  # student of 15 at Demo-BHIS
}


def user(email):
    now = "2026-01-01T00:00:00Z"
    return {"id": PEOPLE[email], "email": email, "aud": "authenticated", "role": "authenticated",
            "app_metadata": {}, "user_metadata": {}, "created_at": now, "updated_at": now}


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):  # /auth/v1/token?grant_type=password, or /auth/v1/admin/users to create an account
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or "{}")
        email = body.get("email")
        if self.path.startswith("/auth/v1/admin/users"):
            if email in PEOPLE:
                return self.reply(422, {"code": 422, "error_code": "email_exists", "msg": "Already registered"})
            PEOPLE[email] = str(uuid.uuid4())
            return self.reply(200, user(email))
        if body.get("password") == "wrong-password":  # the only one that fails, for tests
            return self.reply(400, {"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"})
        if email not in PEOPLE:
            return self.reply(400, {"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"})
        self.reply(200, {"access_token": email, "refresh_token": "demo", "token_type": "bearer",
                         "expires_in": 3600, "user": user(email)})

    def do_GET(self):  # /auth/v1/user
        email = self.headers.get("Authorization", "").removeprefix("Bearer ")
        self.reply(200, user(email)) if email in PEOPLE else self.reply(403, {"msg": "bad token"})

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("0.0.0.0", 9999), Handler).serve_forever()
