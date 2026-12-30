#!/usr/bin/env python3
"""Walks through an inter-school event against the throwaway demo backend: infra/demo/stack.sh up, then run this."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

from demo_api import call, check, finish, reseed

reseed()
QUIZ, SPORTS = "bbbbbbbb-0000-4000-8000-000000000005", "bbbbbbbb-0000-4000-8000-000000000002"
ROHAN, LILA, NIA, AARAV = (f"cccccccc-0000-4000-8000-00000000000{i}" for i in (2, 3, 4, 1))
ZOYA_ID = "aaaaaaaa-0000-4000-8000-000000000004"
ADMIN, MEERA, KIRAN, ZOYA = (f"{n}@example.com" for n in ("priya", "meera", "kiran", "zoya"))
GUEST = f"olga{int(time.time())}@example.com"
OPEN = f"/open-events/demo-circle/{QUIZ}"


def bhis(method, path, who, body=None):
    return call(method, path, who, body, tenant="demo-bhis")


def soon(days):
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def born(age):
    return f"{date.today().year - age - 1}-01-01" if date.today().month < 3 else f"{date.today().year - age}-01-01"


def quiz(**changes):
    code, body = call("PUT", f"/events/{QUIZ}", ADMIN, changes)
    assert code == 200, body


def applications(status="pending"):
    return call("GET", f"/applications/?status={status}", ADMIN)[1]


def decide(application_id, decision, who=ADMIN, **more):
    return call("POST", f"/applications/{application_id}", who, {"decision": decision, **more})


def mine(who, tenant="demo-circle"):
    return call("GET", "/open-events/mine", who, tenant=tenant)[1]


# What visitors see
code, notices = call("GET", "/open-events")
check("visitors see only the open event", [n["title"] for n in notices], ["Inter-School Quiz"])
check("the notice has no private details", {"description", "current_registrations", "max_registrations", "invited_tenants"} & set(notices[0]), set())
check("one notice", call("GET", OPEN), 200)
check("a private event has no notice", call("GET", f"/open-events/demo-circle/{SPORTS}"), 404)
check("a wrong id", call("GET", "/open-events/demo-circle/nonsense"), 401)
for path in ("/open-events/mine", OPEN + "/me", f"/events/{QUIZ}", "/applications/", "/applications/schools"):
    check(f"login needed: {path}", call("GET", path), 401)
check("login needed to apply", call("POST", OPEN + "/apply", body={}), 401)

# A member of the other school
me = bhis("GET", OPEN + "/me", KIRAN)[1]
check("the form knows the parent", (me["kind"], me["applicant"]["phone"]), ("member", "555-0163"))
people = {p["full_name"]: bool(p["problems"]) for p in me["people"]}
check("only approved children, with reasons", people, {"Lila Shah": True, "Rohan Shah": False, "Zoya Shah": True})
check("too young", bhis("POST", OPEN + "/apply", KIRAN, {"student_id": LILA}), 409)
check("child the school hasn't approved", bhis("POST", OPEN + "/apply", KIRAN, {"student_id": NIA}), 403)
check("someone else's child", bhis("POST", OPEN + "/apply", KIRAN, {"student_id": AARAV}), 403)
check("made-up child", bhis("POST", OPEN + "/apply", KIRAN, {"full_name": "No One", "dob": born(10), "grade": 5, "school_name": "X School", "is_parent": True}), 403)
check("student under 18 needs the parent", bhis("POST", OPEN + "/apply", ZOYA, {"student_id": ZOYA_ID}), 403)
check("private event can't be applied for", bhis("POST", f"/open-events/demo-circle/{SPORTS}/apply", KIRAN, {"student_id": ROHAN}), 404)
rohan = check("the parent applies", bhis("POST", OPEN + "/apply", KIRAN, {"student_id": ROHAN}), 201)["id"]
check("not twice", bhis("POST", OPEN + "/apply", KIRAN, {"student_id": ROHAN}), 409)
check("the host's own people use the event page", call("POST", OPEN + "/apply", MEERA, {"student_id": AARAV}), 409)
check("still no way into the host school", [e["title"] for e in call("GET", "/events/", KIRAN, tenant="demo-circle")[1]], [])
check("nor to its event", call("GET", f"/events/{QUIZ}", KIRAN, tenant="demo-circle"), 404)

# A guest
guest = {"email": GUEST, "full_name": "Olga Reyes", "phone": "555-0188", "password": "a-good-password"}
check("guest without a phone", call("POST", "/users/register/guest", body={**guest, "phone": ""}), 422)
check("another person's account", call("POST", "/users/register/guest", body={**guest, "email": KIRAN, "password": "wrong-password"}), 400)
check("guest signs up", call("POST", "/users/register/guest", body=guest), 201)
check("guest logs in", call("POST", "/users/login", body={"email": GUEST, "password": "a-good-password"}), 200)
check("role is guest", call("GET", "/users/me", GUEST)[1]["role"], "guest")
for method, path in (("GET", "/events/"), ("GET", f"/events/{QUIZ}"), ("GET", "/users/me/children"), ("GET", "/users/me/events"), ("GET", "/applications/"),
                     ("GET", "/approvals/"), ("GET", "/admin/users"), ("POST", f"/users/events/{QUIZ}/register"), ("POST", "/users/contact")):
    check(f"guest refused: {method} {path}", call(method, path, GUEST, {} if method == "POST" else None), 403)
child = {"full_name": "Mia Reyes", "dob": born(10), "grade": 5, "school_name": "Hill View School", "is_parent": True}
check("details missing", call("POST", OPEN + "/apply", GUEST, {"full_name": "Mia Reyes"}), 400)
check("must be the parent", call("POST", OPEN + "/apply", GUEST, {**child, "is_parent": False}), 400)
check("wrong grade", call("POST", OPEN + "/apply", GUEST, {**child, "grade": 9}), 409)
check("too old", call("POST", OPEN + "/apply", GUEST, {**child, "dob": born(16)}), 409)
mia = check("guest applies", call("POST", OPEN + "/apply", GUEST, child), 201)["id"]
check("guest not twice", call("POST", OPEN + "/apply", GUEST, {**child, "full_name": "MIA Reyes"}), 409)
check("guest sees only their own", [a["full_name"] for a in mine(GUEST)], ["Mia Reyes"])
check("no description before approval", mine(GUEST)[0]["description"], None)
check("someone else's application", call("DELETE", f"/open-events/mine/demo-circle/{rohan}", GUEST), 404)

# The organizer
for who in (MEERA, GUEST):
    check("only organizers decide", decide(mia, "approved", who), 403)
check("the other school's people can't decide", bhis("POST", f"/applications/{rohan}", KIRAN, {"decision": "approved"}), 403)
check("two waiting", call("GET", "/applications/count", ADMIN)[1], {"waiting": 2})
rows = {a["full_name"]: a for a in applications()}
check("the app says who was checked before", (rows["Rohan Shah"]["home_school"], rows["Mia Reyes"]["home_school"]), ("Demo-BHIS", None))
check("a question needs words", decide(mia, "more_info"), 400)
check("organizer asks", decide(mia, "more_info", message="Please show the school ID.", note="private note"), 200)
check("guest reads it, not the note", (mine(GUEST)[0]["message"], "private note" in json.dumps(mine(GUEST))), ("Please show the school ID.", False))
check("guest answers", call("POST", f"/open-events/mine/demo-circle/{mia}/reply", GUEST, {"reply": "Sent by email."}), 200)
check("only one answer", call("POST", f"/open-events/mine/demo-circle/{mia}/reply", GUEST, {"reply": "Again"}), 409)
check("unknown check", decide(mia, "approved", checks=["made_up"]), 400)
check("no files before approval", call("GET", f"/open-events/mine/demo-circle/{mia}/files", GUEST), 403)
check("guest approved", decide(mia, "approved", checks=["school_id", "age_proof"]), 200)
check("history", [h["action"] for h in applications("approved")[0]["history"]], ["approved", "reply", "more_info"])
check("description after approval", "Three rounds" in mine(GUEST)[0]["description"], True)
check("files after approval", call("GET", f"/open-events/mine/demo-circle/{mia}/files", GUEST), 200)
check("member approved", decide(rohan, "approved"), 200)
check("both count", call("GET", f"/events/{QUIZ}", ADMIN)[1]["current_registrations"], 2)
listed = call("GET", f"/events/{QUIZ}/registrations", ADMIN)[1]
check("both on the list", (listed["total"], sorted(r["student_name"] for r in listed["registrations"])), (2, ["Mia Reyes", "Rohan Shah"]))

# Places per school
more = [call("POST", OPEN + "/apply", GUEST, {**child, "full_name": f"Kid {i}", "school_name": " hill view SCHOOL"})[1]["id"] for i in range(3)]
with ThreadPoolExecutor(3) as pool:
    check("one more place for the school, not three", sorted(pool.map(lambda i: decide(i, "approved")[0], more)), [200, 409, 409])
check("school is full", call("POST", OPEN + "/apply", GUEST, {**child, "full_name": "Kid 9"}), 409)
check("cancel gives the place back", call("DELETE", f"/open-events/mine/demo-circle/{mia}", GUEST), 200)
check("nothing is kept", mia in json.dumps(applications("approved")), False)
quiz(registration_cancellation_cutoff=soon(-1))
check("too late to cancel", bhis("DELETE", f"/open-events/mine/demo-circle/{rohan}", KIRAN), 409)
quiz(registration_cancellation_cutoff=None)

# Rules of the event
check("lowest above highest", call("PUT", f"/events/{QUIZ}", ADMIN, {"min_age": 12, "max_age": 9}), 422)
quiz(invited_tenants=["demo-bhis"])
check("not invited", call("POST", OPEN + "/apply", GUEST, {**child, "full_name": "Kid 10", "school_name": "Lake School"}), 409)
check("notice says invited only", call("GET", OPEN)[1]["invited_only"], True)
quiz(invited_tenants=[], application_deadline=soon(-1))
check("any school again", call("GET", OPEN)[1]["invited_only"], False)
check("after the deadline", call("POST", OPEN + "/apply", GUEST, {**child, "full_name": "Kid 11", "school_name": "Lake School"}), 409)
check("also for members", call("POST", f"/users/events/{QUIZ}/register", MEERA, {"student_id": AARAV}), 409)
quiz(application_deadline=None, max_registrations=2)
check("event is full", call("POST", OPEN + "/apply", GUEST, {**child, "full_name": "Kid 12", "school_name": "Lake School"}), 409)
quiz(max_registrations=40)

# Members, with approval
quiz(needs_approval=True, min_age=None, min_grade=None)
register = {"student_id": AARAV}
check("member waits", call("POST", f"/users/events/{QUIZ}/register", MEERA, register)[1]["status"], "pending")
check("not yet registered", QUIZ in json.dumps(call("GET", "/users/me/events", MEERA)[1]), False)
check("cancel while waiting", call("DELETE", f"/users/events/{QUIZ}/register", MEERA, register), 200)
check("member asks again", call("POST", f"/users/events/{QUIZ}/register", MEERA, register), 201)
aarav = next(a["id"] for a in applications() if a["full_name"] == "Aarav Nair")
check("member approved", decide(aarav, "approved"), 200)
check("now registered", QUIZ in json.dumps(call("GET", "/users/me/events", MEERA)[1]), True)
check("counted once", call("GET", f"/events/{QUIZ}", ADMIN)[1]["current_registrations"], 3)
check("removed again", decide(aarav, "declined", message="Sorry, a mistake."), 200)
check("no longer registered", QUIZ in json.dumps(call("GET", "/users/me/events", MEERA)[1]), False)
quiz(needs_approval=False)
check("declined stays declined", call("POST", f"/users/events/{QUIZ}/register", MEERA, register), 403)

# Closing the event to other schools
quiz(audience="school")
check("notice is gone", call("GET", OPEN), 404)
waiting = [a for a in applications() if a["is_guest"]]
check("and nobody new gets in", decide(waiting[0]["id"], "approved"), 409)
check("approved guests keep their place", [a["status"] for a in mine(KIRAN, "demo-bhis")], ["approved"])

finish()
