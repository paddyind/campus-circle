"""Who may take part in an event. No database access here, so the rules are easy to test."""
import re
from datetime import datetime, timezone

from app.core.membership import ADULT_AGE, age_on


def grade_number(name: str | None) -> int | None:
    """"Grade 5" or "5 B" -> 5. Names without a number ("LKG") have none."""
    found = re.search(r"\d+", name or "")
    return int(found.group()) if found and 1 <= int(found.group()) <= 12 else None


def _outside(value: int, low: int | None, high: int | None) -> bool:
    return (low is not None and value < low) or (high is not None and value > high)


def _range(low: int | None, high: int | None) -> str:
    if low is not None and high is not None:
        return f"{low}" if low == high else f"{low} to {high}"
    return f"{low} and up" if low is not None else f"up to {high}"


def closed_reason(event: dict, now: datetime | None = None) -> str | None:
    """Why nobody can register or apply any more."""
    now = now or datetime.now(timezone.utc)
    if event["start_time"] <= now:
        return "This event has already started."
    if event.get("application_deadline") and event["application_deadline"] < now:
        return "The deadline to register has passed."
    return None


def person_problems(event: dict, dob, grade: str | None) -> list[str]:
    """Why this person doesn't fit the event's age and grade rules. Age counts on the day of the event."""
    out = []
    if event.get("min_age") is not None or event.get("max_age") is not None:
        wanted = _range(event.get("min_age"), event.get("max_age"))
        if not dob:
            out.append(f"This event is for age {wanted}, but the date of birth is missing.")
        else:
            age = age_on(dob, event["start_time"].date())
            if _outside(age, event.get("min_age"), event.get("max_age")):
                out.append(f"This event is for age {wanted}; age on the day is {age}.")
    if event.get("min_grade") is not None or event.get("max_grade") is not None:
        wanted = _range(event.get("min_grade"), event.get("max_grade"))
        number = grade_number(grade)
        if number is None:
            out.append(f"This event is for Grade {wanted}, but the grade is missing.")
        elif _outside(number, event.get("min_grade"), event.get("max_grade")):
            out.append(f"This event is for Grade {wanted}, not Grade {number}.")
    return out


def guest_problems(event: dict, home_tenant: str | None) -> list[str]:
    """Whether people of this school may apply at all."""
    if event.get("audience") != "open":
        return ["This event is not open to other schools."]
    if event.get("invited_tenants") and home_tenant not in event["invited_tenants"]:
        return ["This event is only for invited schools."]
    return []


def place_problems(event: dict, taken: int, from_school: int | None = None) -> list[str]:
    """from_school: guests already approved from the same school; None for the school's own members."""
    if event.get("max_registrations") is not None and taken >= event["max_registrations"]:
        return ["This event is full."]
    if from_school is not None and event.get("max_per_school") is not None and from_school >= event["max_per_school"]:
        return [f"All {event['max_per_school']} places for this school are taken."]
    return []


def needs_a_parent(dob) -> bool:
    return not dob or age_on(dob) < ADULT_AGE
