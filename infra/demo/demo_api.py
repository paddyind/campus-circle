"""Shared by the check_*.py scripts: calls to the throwaway demo backend (stack.sh) and a tally of the results."""
import json
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

API = "http://localhost:3191/api"
failed = 0


def call(method, path, who=None, body=None, tenant="demo-circle"):
    headers = {"Content-Type": "application/json", "X-Tenant": tenant}
    if who:
        headers["Authorization"] = f"Bearer {who}"  # the stand-in sign-in uses the email as token
    req = urllib.request.Request(API + path, method=method, headers=headers, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or "null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or "null")


def check(name, got, want):
    global failed
    is_answer = isinstance(want, int) and isinstance(got, tuple)  # compare the HTTP status
    ok = (got[0] if is_answer else got) == want
    failed += not ok
    print("ok  " if ok else "FAIL", name, "" if ok else f"-> {got}, expected {want}")
    return got[1] if is_answer else got


def reseed():
    subprocess.run([str(Path(__file__).with_name("stack.sh")), "reseed"], check=True)


def finish():
    reseed()
    print("All good." if not failed else f"{failed} failed.")
    raise SystemExit(bool(failed))
