"""Applications for events, seen from the school that runs the event: applying as a member, and the organizer's decision."""
from collections import defaultdict
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth.roles import RoleChecker
from app.core.database import execute_query, execute_query_one, transaction
from app.core.event_rules import closed_reason, guest_problems, person_problems, place_problems
from app.core.membership import OFFLINE_CHECKS, age_on
from app.core.tenant import get_current_tenant
from app.core.tenant_resolution import get_all_tenants
from app.schemas import ApprovalDecision

router = APIRouter()
organizers = RoleChecker(["admin", "event_organizer", "event_owner"])


def places_taken(run, event_id) -> int:
    """Registered members plus approved guests. Call after locking the event."""
    return run(
        """SELECT (SELECT count(*) FROM campus_circle.event_registrations WHERE event_id = %s)
                + (SELECT count(*) FROM campus_circle.event_applications WHERE event_id = %s AND is_guest AND status = 'approved') AS n""",
        (event_id, event_id))[0]["n"]


def places_of_school(run, event_id, home_tenant: str | None, school_name: str) -> int:
    return run(
        """SELECT count(*) AS n FROM campus_circle.event_applications WHERE event_id = %s AND is_guest AND status = 'approved'
             AND home_tenant IS NOT DISTINCT FROM %s AND lower(trim(school_name)) = lower(trim(%s))""",
        (event_id, home_tenant, school_name))[0]["n"]


def lock_event(run, event_id) -> dict:
    """Locking makes people who want the last places wait for each other."""
    rows = run("SELECT * FROM campus_circle.events WHERE id::text = %s AND is_published FOR UPDATE", (str(event_id),))
    if not rows:
        raise HTTPException(status_code=404, detail="Event not found")
    return rows[0]


def refuse(problems: list[str], status: int = 409) -> None:
    if problems:
        raise HTTPException(status_code=status, detail=" ".join(problems))


def applicant_of(user: dict) -> dict:
    """Contact details of the logged-in member (parent, student or staff) in the current school."""
    row = execute_query_one(
        """SELECT COALESCE(p.full_name, s.full_name) AS full_name, p.phone FROM campus_circle.users u
           LEFT JOIN campus_circle.parents p ON p.id = u.id LEFT JOIN campus_circle.students s ON s.id = u.id WHERE u.id = %s""",
        (user["sub"],)) or {}
    phone = row.get("phone")
    return {"id": user["sub"], "name": row.get("full_name") or user.get("email"), "email": user.get("email") or "",
            "phone": None if phone == "N/A" else phone}


STUDENT = """SELECT s.id, s.full_name, s.dob, s.approval_status, c.name AS grade, sch.name AS school_name
             FROM campus_circle.students s LEFT JOIN campus_circle.classes c ON c.id = s.class_id
             LEFT JOIN campus_circle.schools sch ON sch.id = s.school_id WHERE """


def add_application(run, event_id, person: dict, applicant: dict, home_tenant: str | None, is_guest: bool) -> str:
    row = run(
        """INSERT INTO campus_circle.event_applications
             (event_id, is_guest, home_tenant, student_id, full_name, dob, grade, school_name,
              applicant_id, applicant_name, applicant_email, applicant_phone)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING RETURNING id""",
        (event_id, is_guest, home_tenant, person.get("id"), person["full_name"], person["dob"], person["grade"], person["school_name"],
         applicant["id"], applicant["name"], applicant["email"], applicant["phone"]))
    if not row:
        raise HTTPException(status_code=409, detail=f"There is already an application for {person['full_name']}.")
    return str(row[0]["id"])


def apply_as_member(event_id: str, student_id: str, user: dict) -> str:
    """A member registers for an event of their own school. Returns "registered", or "pending" if the organizer decides."""
    tenant = get_current_tenant()
    applicant = applicant_of(user)
    with transaction() as run:
        event = lock_event(run, event_id)
        student = run(STUDENT + "s.id::text = %s", (student_id,))
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
        student = student[0]
        if student["approval_status"] != "approved":
            raise HTTPException(status_code=403, detail="The school still has to approve this child. You can register after that.")
        if run("SELECT 1 FROM campus_circle.event_registrations WHERE event_id = %s AND student_id = %s", (event["id"], student["id"])):
            raise HTTPException(status_code=400, detail="This child is already registered for this event")
        refuse([r for r in [closed_reason(event)] if r] + person_problems(event, student["dob"], student["grade"])
               + place_problems(event, places_taken(run, event["id"])))
        if event["needs_approval"]:
            add_application(run, event["id"], {**student, "school_name": student["school_name"] or tenant["name"]}, applicant, tenant["slug"], False)
            return "pending"
        # Left over if the organizer switched approval off in the meantime
        run("DELETE FROM campus_circle.event_applications WHERE event_id = %s AND student_id = %s AND NOT is_guest AND status IN ('pending', 'more_info')",
            (event["id"], student["id"]))
        if run("SELECT 1 FROM campus_circle.event_applications WHERE event_id = %s AND student_id = %s AND NOT is_guest AND status = 'declined'",
               (event["id"], student["id"])):
            raise HTTPException(status_code=403, detail="The organizer declined this registration.")
        run("INSERT INTO campus_circle.event_registrations (student_id, event_id) VALUES (%s, %s)", (student["id"], event["id"]))
    return "registered"


# ----- The organizer's side -----

def _problems(run, event: dict, a: dict) -> list[str]:
    """Why this application can't be approved now. The deadline is only for applying."""
    out = ["This event has already started."] if closed_reason({**event, "application_deadline": None}) else []
    if a["is_guest"]:
        out += guest_problems(event, a["home_tenant"])
    from_school = places_of_school(run, event["id"], a["home_tenant"], a["school_name"]) if a["is_guest"] else None
    return out + person_problems(event, a["dob"], a["grade"]) + place_problems(event, places_taken(run, event["id"]), from_school)


@router.get("/schools")
def other_schools(request: Request, _=Depends(organizers)):
    """Schools on CampusCircle that an organizer can invite."""
    return [{"slug": t["slug"], "name": t["name"]} for t in get_all_tenants() if t["slug"] != request.state.tenant["slug"]]


@router.get("/count")
def count_waiting(_=Depends(organizers)):
    return {"waiting": execute_query("SELECT count(*) AS n FROM campus_circle.event_applications WHERE status = 'pending'")[0]["n"]}


@router.get("/")
def list_applications(status: Literal["pending", "more_info", "approved", "declined"] = "pending", _=Depends(organizers)):
    names = {t["slug"]: t["name"] for t in get_all_tenants()}
    with transaction() as run:
        rows = run("SELECT * FROM campus_circle.event_applications WHERE status = %s ORDER BY created_at LIMIT 200", (status,))
        events = {e["id"]: e for e in run("SELECT * FROM campus_circle.events WHERE id = ANY(%s::uuid[])", ([str(r["event_id"]) for r in rows],))}
        history = defaultdict(list)
        for h in run("""SELECT application_id, action, checks, note, message, actor_name, created_at FROM campus_circle.approval_history
                        WHERE application_id = ANY(%s::uuid[]) ORDER BY id DESC""", ([str(r["id"]) for r in rows],)):
            history[h.pop("application_id")].append(h)
        out = []
        for a in rows:
            event = events[a["event_id"]]
            out.append({
                **{k: v for k, v in a.items() if k not in ("student_id", "applicant_id")},
                "home_school": names.get(a["home_tenant"]),
                "event_title": event["title"], "event_start": event["start_time"],
                "age": age_on(a["dob"], event["start_time"].date()) if a["dob"] else None,
                "places": {"taken": places_taken(run, event["id"]), "total": event["max_registrations"],
                           "from_school": places_of_school(run, event["id"], a["home_tenant"], a["school_name"]) if a["is_guest"] else None,
                           "per_school": event["max_per_school"]},
                "blockers": [] if status == "approved" else _problems(run, event, a),
                "history": history[a["id"]],
            })
    return out


@router.post("/{application_id}")
def decide(application_id: str, data: ApprovalDecision, user: dict = Depends(organizers)):
    if data.decision == "more_info" and not (data.message or "").strip():
        raise HTTPException(status_code=400, detail="Please write what you need from the person.")
    if set(data.checks) - set(OFFLINE_CHECKS):
        raise HTTPException(status_code=400, detail="Unknown check.")
    found = execute_query_one("SELECT event_id FROM campus_circle.event_applications WHERE id::text = %s", (application_id,))
    if not found:
        raise HTTPException(status_code=404, detail="Application not found. It may have been withdrawn.")
    decided_by = applicant_of(user)["name"]
    with transaction() as run:
        # The event first, like everywhere else, so two decisions can't give away the same last place.
        event = lock_event(run, found["event_id"])
        rows = run("SELECT * FROM campus_circle.event_applications WHERE id::text = %s FOR UPDATE", (application_id,))
        if not rows:
            raise HTTPException(status_code=404, detail="Application not found. It may have been withdrawn.")
        a = rows[0]
        if data.decision == "approved" and a["status"] != "approved":
            refuse(_problems(run, event, a))
        run("UPDATE campus_circle.event_applications SET status = %s, updated_at = now() WHERE id = %s", (data.decision, a["id"]))
        if not a["is_guest"]:
            if data.decision == "approved":
                if not run("SELECT 1 FROM campus_circle.students WHERE id = %s AND approval_status = 'approved'", (a["student_id"],)):
                    raise HTTPException(status_code=409, detail="The school has to approve this student first.")
                run("INSERT INTO campus_circle.event_registrations (student_id, event_id) VALUES (%s, %s) ON CONFLICT DO NOTHING", (a["student_id"], event["id"]))
            else:
                run("DELETE FROM campus_circle.event_registrations WHERE student_id = %s AND event_id = %s", (a["student_id"], event["id"]))
        run("""INSERT INTO campus_circle.approval_history (application_id, action, checks, note, message, actor_id, actor_name)
               VALUES (%s, %s, to_jsonb(%s::text[]), %s, %s, %s, %s)""",
            (a["id"], data.decision, data.checks, data.note, data.message, user["sub"], decided_by))
    return {"id": application_id, "status": data.decision}
