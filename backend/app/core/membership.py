"""Rules for joining a school. No database access here, so they are easy to test."""
import re
import secrets
from datetime import date

OWN_LOGIN_AGE = 14  # younger children are added by a parent
ADULT_AGE = 18  # younger students need a parent's approval
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L

# What the admin can tick after checking a person outside the app
OFFLINE_CHECKS = ("age_proof", "school_id", "grade_confirmed", "known_in_person")

_SELF = r"/api/users/me"
_ID = r"/[0-9a-fA-F-]{36}"
_ALWAYS = (
    ("GET", _SELF),
    ("GET", _SELF + r"/application"),
    ("GET", r"/api/tenants(/current)?"),
    # Open events check by themselves who may apply (api/open_events.py)
    ("GET", r"/api/open-events(/.*)?"),
    ("POST", r"/api/open-events/.*"),
    ("DELETE", r"/api/open-events/.*"),
)
_WAITING = _ALWAYS + (
    ("PUT", _SELF),
    ("POST", _SELF + r"/application"),
    ("GET", _SELF + r"/schools"),
    ("GET", _SELF + r"/children"),
    ("POST", _SELF + r"/children"),
    ("PUT", _SELF + r"/children" + _ID),
    ("GET", _SELF + r"/consents"),
    ("POST", _SELF + r"/consents" + _ID),
)


def may_use(method: str, path: str, status: str | None) -> bool:
    """Everything is closed until the school approves, except a person's own application."""
    if status == "approved":
        return True
    routes = _WAITING if status in ("pending", "more_info") else _ALWAYS
    path = path.rstrip("/")
    return any(method == m and re.fullmatch(p, path) for m, p in routes)


def age_on(dob: date, day: date | None = None) -> int:
    day = day or date.today()
    return day.year - dob.year - ((day.month, day.day) < (dob.month, dob.day))


def new_join_code() -> str:
    return "".join(secrets.choice(CODE_LETTERS) for _ in range(8))


def clean_join_code(text: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (text or "").upper())


def blockers(kind: str, person: dict) -> list[str]:
    """Why this person can't be approved yet. kind: "user" (has a login) or "child" (added by a parent)."""
    out = []
    if kind == "child":
        if not person.get("parent_approved"):
            out.append("Approve the parent first.")
        if not person.get("dob"):
            out.append("Date of birth is missing.")
    elif person.get("role") == "student":
        if not person.get("dob"):
            out.append("Date of birth is missing.")
        elif age_on(person["dob"]) < ADULT_AGE:
            if person.get("parent_consent") == "refused":
                out.append("The parent said no.")
            elif person.get("parent_consent") != "given":
                out.append("Waiting for the parent's approval.")
            elif not person.get("parent_approved"):
                out.append("Approve the parent first.")
    return out
