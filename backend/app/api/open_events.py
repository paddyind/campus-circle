"""
Events that a school opened to other schools: the short public notice, applying from outside, and one's own applications.

Applicants never get into the host school: they read one event through these routes, and only their own applications.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from psycopg2 import sql

from app.api.applications import STUDENT, add_application, applicant_of, lock_event, places_of_school, places_taken, refuse
from app.api.membership import guest_profile
from app.auth.dependencies import get_current_user
from app.core.database import execute_query, execute_query_one, execute_query_public, transaction
from app.core.event_rules import closed_reason, guest_problems, needs_a_parent, person_problems, place_problems
from app.core.membership import age_on
from app.core.storage import get_resource_path
from app.core.tenant import get_current_tenant, in_school
from app.core.tenant_resolution import get_all_tenants, get_tenant_feature
from app.schemas import ApplicationReply, EventApplication

router = APIRouter()

# Everything a visitor may know. Never the description, files, participants or numbers of a school.
NOTICE = """
    SELECT {slug} AS school, e.id, e.title, e.start_time, e.end_time, e.location, e.public_notice, e.application_deadline,
           e.min_age, e.max_age, e.min_grade, e.max_grade, e.max_per_school, e.invited_tenants IS NOT NULL AS invited_only,
           COALESCE(s.name, {name}) AS school_name
    FROM {schema}.events e LEFT JOIN {schema}.schools s ON s.id = e.school_id
    WHERE e.audience = 'open' AND e.is_published AND e.start_time > now()"""


def _hosts() -> list[dict]:
    return [t for t in get_all_tenants() if get_tenant_feature(t, "open_events")]


def _host(slug: str) -> dict:
    tenant = next((t for t in _hosts() if t["slug"] == slug), None)
    if not tenant:
        raise HTTPException(status_code=404, detail="Event not found")
    return tenant


def _valid(event_id: str) -> str:
    try:
        return str(uuid.UUID(event_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Event not found")


def _notices(tenants: list[dict], event_id: str | None = None) -> list[dict]:
    if not tenants:
        return []
    parts = [sql.SQL(NOTICE).format(slug=sql.Literal(t["slug"]), name=sql.Literal(t["name"]), schema=sql.Identifier(t["schema_app"]))
             + (sql.SQL(" AND e.id = {}").format(sql.Literal(event_id)) if event_id else sql.SQL("")) for t in tenants]
    rows = execute_query_public(sql.SQL(" UNION ALL ").join(parts) + sql.SQL(" ORDER BY start_time LIMIT 200"))
    return [{**r, "closed": closed_reason(r)} for r in rows]


@router.get("")
def list_open_events():
    """Public."""
    return _notices(_hosts())


# ----- One's own applications (before /{slug}/{event_id}, which would also match) -----

@router.get("/mine")
def my_applications(user: dict = Depends(get_current_user)):
    out = []
    for tenant in get_all_tenants():
        with in_school(tenant):
            for a in execute_query(
                """SELECT a.id, a.event_id, a.is_guest, a.status, a.full_name, a.grade, a.school_name, a.created_at,
                          e.title, e.start_time, e.end_time, e.location, COALESCE(s.name, %s) AS host_name,
                          CASE WHEN a.status = 'approved' THEN e.description END AS description,
                          COALESCE(e.registration_cancellation_cutoff, e.start_time) > now() AS can_withdraw,
                          (SELECT h.message FROM campus_circle.approval_history h
                             WHERE h.application_id = a.id AND h.action <> 'reply' ORDER BY h.id DESC LIMIT 1) AS message
                   FROM campus_circle.event_applications a JOIN campus_circle.events e ON e.id = a.event_id
                   LEFT JOIN campus_circle.schools s ON s.id = e.school_id
                   WHERE a.applicant_id = %s""", (tenant["name"], user["sub"])):
                out.append({**a, "school": tenant["slug"]})
    return sorted(out, key=lambda a: a["start_time"])


def _mine(run, application_id: str, user: dict, lock: bool = False) -> dict:
    rows = run("SELECT * FROM campus_circle.event_applications WHERE id::text = %s AND applicant_id = %s" + (" FOR UPDATE" if lock else ""),
               (application_id, user["sub"]))
    if not rows:
        raise HTTPException(status_code=404, detail="Application not found")
    return rows[0]


def _school(slug: str) -> dict:
    """Any school, also if it closed its open events meanwhile: people keep their applications."""
    tenant = next((t for t in get_all_tenants() if t["slug"] == slug), None)
    if not tenant:
        raise HTTPException(status_code=404, detail="Application not found")
    return tenant


@router.post("/mine/{slug}/{application_id}/reply")
def answer(slug: str, application_id: str, data: ApplicationReply, user: dict = Depends(get_current_user)):
    with in_school(_school(slug)), transaction() as run:
        a = _mine(run, application_id, user, lock=True)
        if a["status"] != "more_info":
            raise HTTPException(status_code=409, detail="There is no open question.")
        run("UPDATE campus_circle.event_applications SET status = 'pending', updated_at = now() WHERE id = %s", (a["id"],))
        run("""INSERT INTO campus_circle.approval_history (application_id, action, message, actor_id, actor_name)
               VALUES (%s, 'reply', %s, %s, %s)""", (a["id"], data.reply, user["sub"], a["applicant_name"]))
    return {"status": "pending"}


@router.delete("/mine/{slug}/{application_id}")
def withdraw(slug: str, application_id: str, user: dict = Depends(get_current_user)):
    """Removes the application and everything stored about the person for it."""
    with in_school(_school(slug)), transaction() as run:
        a = _mine(run, application_id, user)
        event = run("SELECT * FROM campus_circle.events WHERE id = %s FOR UPDATE", (a["event_id"],))[0]
        a = _mine(run, application_id, user, lock=True)
        if a["status"] == "declined":
            raise HTTPException(status_code=409, detail="This application is already decided.")
        if a["status"] == "approved" and run("SELECT %s <= now() AS late", (event["registration_cancellation_cutoff"] or event["start_time"],))[0]["late"]:
            raise HTTPException(status_code=409, detail="It is too late to cancel in the app. Please contact the organizer.")
        if not a["is_guest"]:
            run("DELETE FROM campus_circle.event_registrations WHERE event_id = %s AND student_id = %s", (a["event_id"], a["student_id"]))
        run("DELETE FROM campus_circle.event_applications WHERE id = %s", (a["id"],))
    return {"withdrawn": True}


def _approved_guest(slug: str, application_id: str, user: dict) -> dict:
    a = _mine(execute_query, application_id, user)
    if a["status"] != "approved" or not get_tenant_feature(_school(slug), "event_storage"):
        raise HTTPException(status_code=403, detail="Files are only for approved participants.")
    return a


@router.get("/mine/{slug}/{application_id}/files")
def files(slug: str, application_id: str, user: dict = Depends(get_current_user)):
    with in_school(_school(slug)):
        a = _approved_guest(slug, application_id, user)
        return execute_query(
            """SELECT id, filename, size_bytes FROM campus_circle.event_resources
               WHERE event_id = %s AND visibility = 'participants' ORDER BY filename""", (a["event_id"],))


@router.get("/mine/{slug}/{application_id}/files/{file_id}")
def download(slug: str, application_id: str, file_id: str, user: dict = Depends(get_current_user)):
    with in_school(_school(slug)):
        a = _approved_guest(slug, application_id, user)
        row = execute_query_one(
            """SELECT storage_path, filename FROM campus_circle.event_resources
               WHERE id::text = %s AND event_id = %s AND visibility = 'participants'""", (file_id, a["event_id"]))
    path = get_resource_path(row["storage_path"]) if row else None
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path, filename=row["filename"] or "download")


# ----- One open event -----

@router.get("/{slug}/{event_id}")
def open_event(slug: str, event_id: str):
    """Public."""
    found = _notices([_host(slug)], _valid(event_id))
    if not found:
        raise HTTPException(status_code=404, detail="Event not found")
    return found[0]


def _who(user: dict, host: dict) -> dict:
    """
    In which capacity someone applies, and for whom. Members of a school can only name children that school approved.
    kind: member (of another school), guest, host (belongs to the school of the event), or none.
    """
    home = get_current_tenant()
    with in_school(host):
        if execute_query_one("SELECT 1 FROM campus_circle.users WHERE id = %s", (user["sub"],)):
            return {"kind": "host", "people": []}
    me = execute_query_one("SELECT role, approval_status FROM campus_circle.users WHERE id = %s", (user["sub"],))
    if me and me["approval_status"] == "approved":
        people = []
        if me["role"] == "parent":
            people = execute_query(STUDENT + """s.approval_status = 'approved' AND s.id IN
                (SELECT student_id FROM campus_circle.parent_students WHERE parent_id = %s) ORDER BY s.full_name""", (user["sub"],))
        elif me["role"] == "student":
            people = execute_query(STUDENT + "s.id = %s AND s.approval_status = 'approved'", (user["sub"],))
        return {"kind": "member", "role": me["role"], "home": home, "applicant": applicant_of(user),
                "people": [{**p, "id": str(p["id"]), "school_name": p["school_name"] or home["name"]} for p in people]}
    guest = guest_profile(user["sub"])
    if guest:
        return {"kind": "guest", "home": None, "people": [],
                "applicant": {"id": user["sub"], "name": guest["full_name"], "email": guest["email"], "phone": guest["phone"]}}
    return {"kind": "none", "people": []}


def _parent_missing(who: dict, dob) -> list[str]:
    if who.get("role") == "student" and needs_a_parent(dob):
        return ["Under 18, a parent has to apply. Please ask your parent to log in and apply for you."]
    return []


@router.get("/{slug}/{event_id}/me")
def who_can_i_apply_for(slug: str, event_id: str, user: dict = Depends(get_current_user)):
    """For the application form: the person's children (or themselves), and why one of them can't take part."""
    host = _host(slug)
    event_id = _valid(event_id)
    open_event(slug, event_id)
    who = _who(user, host)
    with in_school(host):
        event = execute_query_one("SELECT * FROM campus_circle.events WHERE id = %s", (event_id,))
    problems = guest_problems(event, who["home"]["slug"] if who.get("home") else None) if who["kind"] in ("member", "guest") else []
    return {
        "kind": who["kind"], "role": who.get("role"), "problems": problems,
        "applicant": {k: v for k, v in who["applicant"].items() if k != "id"} if "applicant" in who else None,
        "people": [{"id": p["id"], "full_name": p["full_name"], "grade": p["grade"], "school_name": p["school_name"],
                    "problems": _parent_missing(who, p["dob"]) + person_problems(event, p["dob"], p["grade"])} for p in who["people"]],
    }


@router.post("/{slug}/{event_id}/apply", status_code=201)
def apply(slug: str, event_id: str, data: EventApplication, user: dict = Depends(get_current_user)):
    host = _host(slug)
    event_id = _valid(event_id)
    who = _who(user, host)
    if who["kind"] == "host":
        raise HTTPException(status_code=409, detail="This event is at your own school. Please register on its event page.")
    if who["kind"] == "none":
        raise HTTPException(status_code=403, detail="Your school has to approve you before you can apply.")
    if who["kind"] == "member":
        person = next((p for p in who["people"] if p["id"] == data.student_id), None)
        if not person:
            raise HTTPException(status_code=403, detail="Please choose one of your children that your school has approved.")
        refuse(_parent_missing(who, person["dob"]), 403)
    else:
        if not (data.full_name and data.dob and data.grade and data.school_name):
            raise HTTPException(status_code=400, detail="Please fill in name, date of birth, grade and school.")
        if not 2 <= age_on(data.dob) <= 100:
            raise HTTPException(status_code=400, detail="Please check the date of birth.")
        if needs_a_parent(data.dob) and not data.is_parent:
            raise HTTPException(status_code=400, detail="Under 18, a parent has to apply.")
        person = {"full_name": data.full_name.strip(), "dob": data.dob, "grade": f"Grade {data.grade}", "school_name": data.school_name.strip()}
    home_slug = who["home"]["slug"] if who["home"] else None
    with in_school(host), transaction() as run:
        event = lock_event(run, event_id)
        if event["audience"] != "open":
            raise HTTPException(status_code=404, detail="Event not found")  # don't confirm that a private event exists
        refuse(guest_problems(event, home_slug) + [r for r in [closed_reason(event)] if r] + person_problems(event, person["dob"], person["grade"])
               + place_problems(event, places_taken(run, event["id"]), places_of_school(run, event["id"], home_slug, person["school_name"])))
        application_id = add_application(run, event["id"], person, who["applicant"], home_slug, True)
    return {"id": application_id, "status": "pending"}
