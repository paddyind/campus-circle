"""The school admin's approval screen: who wants to join, what was checked, and the decision."""
from collections import defaultdict
from typing import Literal

import psycopg2
from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth.roles import RoleChecker
from app.core.database import execute_query, execute_query_one_public, execute_query_public, transaction
from app.core.membership import OFFLINE_CHECKS, age_on, blockers, new_join_code
from app.schemas import ApprovalDecision

router = APIRouter()
admin_only = RoleChecker(["admin"])

# People with a login. A student's parent is the one who gave consent.
USERS = """
    SELECT u.id, 'user' AS kind, u.role, u.approval_status, u.created_at, au.email, COALESCE(p.full_name, s.full_name) AS full_name,
           p.phone, s.dob, sch.name AS school_name, c.name AS class_name, s.parent_email, s.parent_consent, s.parent_consent_at,
           pp.full_name AS parent_name, pu.approval_status = 'approved' AS parent_approved,
           (SELECT string_agg(k.full_name, ', ' ORDER BY k.full_name) FROM campus_circle.parent_students ps
              JOIN campus_circle.students k ON k.id = ps.student_id WHERE ps.parent_id = u.id) AS children
    FROM campus_circle.users u
    LEFT JOIN campus_circle_auth.users au ON au.id = u.id
    LEFT JOIN campus_circle.parents p ON p.id = u.id
    LEFT JOIN campus_circle.students s ON s.id = u.id AND u.role = 'student'
    LEFT JOIN campus_circle.schools sch ON sch.id = s.school_id
    LEFT JOIN campus_circle.classes c ON c.id = s.class_id
    LEFT JOIN campus_circle.parents pp ON pp.id = s.parent_consent_by
    LEFT JOIN campus_circle.users pu ON pu.id = s.parent_consent_by
    WHERE u.role IN ('parent', 'student') AND """
# Children without a login, added by a parent
CHILDREN = """
    SELECT s.id, 'child' AS kind, 'child' AS role, s.approval_status, s.created_at, NULL AS email, s.full_name, NULL AS phone, s.dob,
           sch.name AS school_name, c.name AS class_name, par.email AS parent_email, NULL AS parent_consent,
           NULL::timestamptz AS parent_consent_at, par.names AS parent_name, COALESCE(par.approved, FALSE) AS parent_approved,
           NULL AS children
    FROM campus_circle.students s
    LEFT JOIN campus_circle.schools sch ON sch.id = s.school_id
    LEFT JOIN campus_circle.classes c ON c.id = s.class_id
    LEFT JOIN LATERAL (
      SELECT string_agg(p.full_name, ', ') AS names, string_agg(p.email, ', ') AS email, bool_or(u.approval_status = 'approved') AS approved
      FROM campus_circle.parent_students ps JOIN campus_circle.parents p ON p.id = ps.parent_id
      JOIN campus_circle.users u ON u.id = p.id WHERE ps.student_id = s.id) par ON TRUE
    WHERE s.auth_user_id IS NULL AND NOT EXISTS (SELECT 1 FROM campus_circle.users u WHERE u.id = s.id) AND """


def _slug(request: Request) -> str:
    return request.state.tenant["slug"]


@router.get("/join-code")
def get_join_code(request: Request, _=Depends(admin_only)):
    row = execute_query_one_public("SELECT join_code FROM public.tenants WHERE slug = %s", (_slug(request),))
    return {"code": (row or {}).get("join_code")}


@router.post("/join-code")
def make_join_code(request: Request, _=Depends(admin_only)):
    """A new code; the old one stops working at once."""
    for _attempt in range(3):
        code = new_join_code()
        try:
            execute_query_public("UPDATE public.tenants SET join_code = %s, updated_at = now() WHERE slug = %s", (code, _slug(request)))
            return {"code": code}
        except psycopg2.errors.UniqueViolation:
            continue
    raise HTTPException(status_code=500, detail="Could not make a code. Please try again.")


@router.delete("/join-code")
def close_sign_up(request: Request, _=Depends(admin_only)):
    execute_query_public("UPDATE public.tenants SET join_code = NULL, updated_at = now() WHERE slug = %s", (_slug(request),))
    return {"code": None}


@router.get("/count")
def count_waiting(_=Depends(admin_only)):
    row = execute_query(
        """SELECT (SELECT count(*) FROM campus_circle.users WHERE approval_status = 'pending' AND role IN ('parent', 'student'))
                + (SELECT count(*) FROM campus_circle.students s WHERE approval_status = 'pending'
                     AND s.auth_user_id IS NULL AND NOT EXISTS (SELECT 1 FROM campus_circle.users u WHERE u.id = s.id)) AS waiting""")
    return {"waiting": row[0]["waiting"]}


@router.get("/")
def list_people(status: Literal["pending", "more_info", "approved", "declined"] = "pending", _=Depends(admin_only)):
    people = execute_query(USERS + "u.approval_status = %s ORDER BY (u.role = 'parent') DESC, u.created_at DESC LIMIT 200", (status,)) \
        + execute_query(CHILDREN + "s.approval_status = %s ORDER BY s.created_at DESC LIMIT 200", (status,))
    ids = [str(p["id"]) for p in people]
    history = defaultdict(list)
    for h in execute_query(
        """SELECT user_id, student_id, action, checks, note, message, actor_name, created_at FROM campus_circle.approval_history
           WHERE user_id = ANY(%s::uuid[]) OR student_id = ANY(%s::uuid[]) ORDER BY id DESC""", (ids, ids)
    ):
        history[h["user_id"] or h["student_id"]].append({k: v for k, v in h.items() if not k.endswith("_id")})
    return [{
        **p,
        "age": age_on(p["dob"]) if p["dob"] else None,
        "blockers": blockers(p["kind"], p),
        "history": history[p["id"]],
    } for p in people]


@router.post("/{kind}/{person_id}")
def decide(kind: Literal["user", "child"], person_id: str, data: ApprovalDecision, admin: dict = Depends(admin_only)):
    if data.decision == "more_info" and not (data.message or "").strip():
        raise HTTPException(status_code=400, detail="Please write what you need from the person.")
    unknown = set(data.checks) - set(OFFLINE_CHECKS)
    if unknown:
        raise HTTPException(status_code=400, detail="Unknown check.")
    query, alias = (USERS, "u") if kind == "user" else (CHILDREN, "s")
    table = "users" if kind == "user" else "students"
    column = "user_id" if kind == "user" else "student_id"
    with transaction() as run:
        # Lock first, so details can't change between the check and the decision.
        run("SELECT 1 FROM campus_circle.students WHERE id::text = %s FOR UPDATE", (person_id,))
        rows = run(f"{query} {alias}.id::text = %s", (person_id,))
        if not rows:
            raise HTTPException(status_code=404, detail="Person not found")
        person = rows[0]
        if data.decision == "approved":
            reasons = blockers(kind, person)
            if reasons:
                raise HTTPException(status_code=409, detail=" ".join(reasons))
        run(f"UPDATE campus_circle.{table} SET approval_status = %s, updated_at = now() WHERE id = %s", (data.decision, person["id"]))
        if person["role"] == "student":
            run("UPDATE campus_circle.students SET approval_status = %s WHERE id = %s", (data.decision, person["id"]))
        names = run("SELECT full_name FROM campus_circle.parents WHERE id = %s", (admin["sub"],))
        run(f"""INSERT INTO campus_circle.approval_history ({column}, action, checks, note, message, actor_id, actor_name)
                VALUES (%s, %s, to_jsonb(%s::text[]), %s, %s, %s, %s)""",
            (person["id"], data.decision, data.checks, data.note, data.message, admin["sub"],
             names[0]["full_name"] if names else admin.get("email")))
    return {"id": person_id, "status": data.decision}
