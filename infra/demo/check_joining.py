#!/usr/bin/env python3
"""Walks through joining a school against the throwaway demo backend: infra/demo/stack.sh up, then run this."""
import json
import subprocess
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

API = "http://localhost:3191/api"
EVENT = "bbbbbbbb-0000-4000-8000-000000000001"
ADMIN, MEERA = "priya@example.com", "meera@example.com"
YEAR = date.today().year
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


def waiting(kind, name, status="pending"):
    return next((p for p in call("GET", f"/approvals/?status={status}", ADMIN)[1] if p["kind"] == kind and p["full_name"] == name), None)


def decide(person, decision, **more):
    return call("POST", f"/approvals/{person['kind']}/{person['id']}", ADMIN, {"decision": decision, **more})


subprocess.run([str(Path(__file__).with_name("stack.sh")), "reseed"], check=True)
n = subprocess.run(["date", "+%s"], capture_output=True, text=True).stdout.strip()
PARENT, TEEN, ADULT = f"anil{n}@example.com", f"riya{n}@example.com", f"sam{n}@example.com"
pw = {"password": "a-good-password"}

# Join code
check("wrong code", call("GET", "/users/register/school?code=NOPE2345"), 404)
info = check("code shows the school", call("GET", "/users/register/school?code=demq-2345"), 200)
school = next(s for s in info["schools"] if s["classes"])
place = {"school_id": school["id"], "class_id": school["classes"][0]["id"]}
parent = {"email": PARENT, "full_name": "Anil Kumar", "phone": "555-0177", "join_code": "DEMQ2345", **pw}
check("sign-up without a code", call("POST", "/users/register/parent", body={**parent, "join_code": ""}), 404)
check("short password", call("POST", "/users/register/parent", body={**parent, "password": "short"}), 422)
check("taking over another person's account", call("POST", "/users/register/parent", body={**parent, "email": MEERA, "password": "wrong-password"}), 400)

# Parent signs up and waits
check("parent signs up", call("POST", "/users/register/parent", body=parent), 201)
check("cannot sign up twice", call("POST", "/users/register/parent", body=parent), 400)
check("can log in while waiting", call("POST", "/users/login", body={"email": PARENT, **pw}), 200)
check("status is pending", call("GET", "/users/me", PARENT)[1]["approval_status"], "pending")
for path in ("/events/", f"/events/{EVENT}", "/events/schools/", "/users/me/events", "/admin/users", "/approvals/", "/approvals/join-code"):
    check(f"waiting parent refused: {path}", call("GET", path, PARENT), 403)
check("cannot approve oneself", call("POST", f"/approvals/user/{call('GET', '/users/me', PARENT)[1]['id']}", PARENT, {"decision": "approved"}), 403)
child = check("adds a child while waiting", call("POST", "/users/me/children", PARENT, {"full_name": "Tia Kumar", "dob": f"{YEAR - 9}-02-01", **place}), 201)
check("grade of another school", call("POST", "/users/me/children", PARENT, {"full_name": "X Y", "dob": f"{YEAR - 9}-02-01", "class_id": place["class_id"]}), 400)

# Student under 18
teen = {"email": TEEN, "full_name": "Riya Kumar", "dob": f"{YEAR - 16}-01-01", "join_code": "DEMQ2345", **place, **pw}
check("teen without a parent's email", call("POST", "/users/register/student", body=teen), 400)
check("teen with own email as parent", call("POST", "/users/register/student", body={**teen, "parent_email": TEEN}), 400)
check("too young for an own account", call("POST", "/users/register/student", body={**teen, "dob": f"{YEAR - 10}-01-01", "parent_email": PARENT}), 400)
check("teen signs up", call("POST", "/users/register/student", body={**teen, "parent_email": PARENT.upper()}), 201)
person = waiting("user", "Riya Kumar")
check("no approval without the parent", decide(person, "approved"), 409)
check("another parent sees nothing", call("GET", "/users/me/consents", MEERA)[1], [])
check("another parent cannot agree", call("POST", f"/users/me/consents/{person['id']}", MEERA, {"agree": True}), 404)
check("the teen cannot agree", call("POST", f"/users/me/consents/{person['id']}", TEEN, {"agree": True}), 403)
check("parent is asked", len(call("GET", "/users/me/consents", PARENT)[1]), 1)
check("parent agrees", call("POST", f"/users/me/consents/{person['id']}", PARENT, {"agree": True}), 200)
check("parent must be approved first", decide(person, "approved"), 409)
check("child: parent must be approved first", decide(waiting("child", "Tia Kumar"), "approved"), 409)

# Questions and decisions
anil = waiting("user", "Anil Kumar")
check("a question needs words", decide(anil, "more_info"), 400)
check("admin asks", decide(anil, "more_info", message="Please bring an ID.", note="private note"), 200)
app = call("GET", "/users/me/application", PARENT)[1]
check("parent reads the question", (app["status"], app["message"]), ("more_info", "Please bring an ID."))
check("notes stay with admins", "private note" in json.dumps(app), False)
check("parent answers", call("POST", "/users/me/application", PARENT, {"reply": "Will come on Monday."}), 200)
check("unknown check", decide(anil, "approved", checks=["made_up"]), 400)
check("parent approved", decide(anil, "approved", checks=["age_proof", "known_in_person"], note="Met at school"), 200)
check("history kept", [h["action"] for h in waiting("user", "Anil Kumar", "approved")["history"]], ["approved", "reply", "more_info"])
check("parent sees events", call("GET", "/events/", PARENT), 200)
register = {"student_id": child["id"]}
check("waiting child cannot register", call("POST", f"/users/events/{EVENT}/register", PARENT, register), 403)
check("child approved", decide(waiting("child", "Tia Kumar"), "approved", checks=["grade_confirmed"]), 200)
check("child registers", call("POST", f"/users/events/{EVENT}/register", PARENT, register), 201)
check("same dates keep the approval", call("PUT", f"/users/me/children/{child['id']}", PARENT, {"full_name": "Tia Kumar"})[1]["approval_status"], "approved")
check("new age is checked again", call("PUT", f"/users/me/children/{child['id']}", PARENT, {"dob": f"{YEAR - 8}-02-01"})[1]["approval_status"], "pending")
check("teen approved", decide(person, "approved"), 200)
check("teen sees events", call("GET", "/events/", TEEN), 200)
check("teen cannot change age afterwards", call("PUT", "/users/me", TEEN, {"dob": f"{YEAR - 20}-01-01"}), 403)
check("teen registers", call("POST", f"/users/events/{EVENT}/register", TEEN), 201)

# Adult student, declined
check("adult needs no parent", call("POST", "/users/register/student", body={**teen, "email": ADULT, "full_name": "Sam Old", "dob": f"{YEAR - 20}-01-01"}), 201)
sam = waiting("user", "Sam Old")
check("declined", decide(sam, "declined", message="We don't know you."), 200)
check("declined person is out", call("GET", "/events/", ADULT), 403)
check("declined person cannot reopen", call("POST", "/users/me/application", ADULT, {"reply": "again"}), 403)

# Other school
check("no access to another school", [e["title"][:4] for e in call("GET", "/events/", PARENT, tenant="demo-bhis")[1]].count("BHIS"), 0)

# Last places
call("PUT", f"/events/{EVENT}", ADMIN, {"max_registrations": 11})
kids = []
for i in range(4):
    kid = call("POST", "/users/me/children", MEERA, {"full_name": f"Kid {i}", "dob": f"{YEAR - 9}-02-01"})[1]
    decide({"kind": "child", "id": kid["id"]}, "approved")
    kids.append(kid["id"])
with ThreadPoolExecutor(4) as pool:
    results = sorted(pool.map(lambda k: call("POST", f"/users/events/{EVENT}/register", MEERA, {"student_id": k})[0], kids))
check("only one gets the last place", results, [201, 409, 409, 409])

# Join code changes
new = call("POST", "/approvals/join-code", ADMIN)[1]["code"]
check("old code stops", call("GET", "/users/register/school?code=DEMQ2345"), 404)
check("new code works", call("GET", f"/users/register/school?code={new}"), 200)
check("sign-up closed", call("DELETE", "/approvals/join-code", ADMIN), 200)
check("closed code refused", call("GET", f"/users/register/school?code={new}"), 404)

subprocess.run([str(Path(__file__).with_name("stack.sh")), "reseed"], check=True)
print("All good." if not failed else f"{failed} failed.")
raise SystemExit(bool(failed))
