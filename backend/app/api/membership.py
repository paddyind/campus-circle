"""Joining a school: sign-up with the school's code, the person's own application, and a parent's approval."""
from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth.dependencies import get_current_user
from app.core.accounts import create_or_confirm_account
from app.core.attempts import client_address, code_try, sign_up_try
from app.core.config import ALLOWED_EMAIL_DOMAINS
from app.core.database import execute_query, execute_query_one, execute_query_one_public, execute_query_public, transaction
from app.core.membership import ADULT_AGE, OWN_LOGIN_AGE, age_on, clean_join_code
from app.core.tenant import set_current_tenant
from app.schemas import ApplicationUpdate, ConsentAnswer, GuestCreate, ParentCreate, StudentCreate

router = APIRouter()


def school_for_code(code: str, address: str) -> dict:
    """The tenant this code belongs to; the rest of the request then works in that school."""
    code = clean_join_code(code)
    with code_try(address):
        tenant = execute_query_one_public(
            "SELECT id, name, slug, schema_app, schema_auth, is_internal, settings FROM public.tenants WHERE join_code = %s",
            (code,),
        ) if code else None
        if not tenant:
            raise HTTPException(status_code=404, detail="This join code isn't valid. Please check it with your school.")
    set_current_tenant(dict(tenant))
    return dict(tenant)


def schools_and_grades() -> list[dict]:
    rows = execute_query(
        """SELECT s.id, s.name, c.id AS class_id, c.name AS class_name FROM campus_circle.schools s
           LEFT JOIN campus_circle.classes c ON c.school_id = s.id ORDER BY s.name, c.year, c.name"""
    )
    schools = {}
    for r in rows:
        school = schools.setdefault(str(r["id"]), {"id": str(r["id"]), "name": r["name"], "classes": []})
        if r["class_id"]:
            school["classes"].append({"id": str(r["class_id"]), "name": r["class_name"]})
    return list(schools.values())


def check_grade(school_id: str | None, class_id: str | None) -> None:
    if class_id and not execute_query_one(
        "SELECT 1 FROM campus_circle.classes WHERE id::text = %s AND school_id::text = %s", (class_id, school_id)
    ):
        raise HTTPException(status_code=400, detail="Please choose a grade of the chosen school.")
    if school_id and not execute_query_one("SELECT 1 FROM campus_circle.schools WHERE id::text = %s", (school_id,)):
        raise HTTPException(status_code=400, detail="Please choose a school from the list.")


def check_student(dob, parent_email: str | None, own_email: str) -> None:
    age = age_on(dob)
    if age < OWN_LOGIN_AGE:
        raise HTTPException(status_code=400, detail=f"Under {OWN_LOGIN_AGE}, a parent signs up and adds the child.")
    if age > 100:
        raise HTTPException(status_code=400, detail="Please check the date of birth.")
    if age < ADULT_AGE and not parent_email:
        raise HTTPException(status_code=400, detail=f"Under {ADULT_AGE}, a parent has to approve. Please give a parent's email.")
    if parent_email and parent_email.lower() == own_email.lower():
        raise HTTPException(status_code=400, detail="Please give your parent's email, not your own.")


@router.get("/register/school")
def look_up_code(code: str, request: Request):
    """Name, schools and grades for a join code, so the sign-up form can show them."""
    tenant = school_for_code(code, client_address(request))
    return {"name": tenant["name"], "schools": schools_and_grades()}


def _sign_up(user_data, address: str) -> str:
    """The person's sign-in id; the caller adds the membership and profile."""
    if ALLOWED_EMAIL_DOMAINS and user_data.email.split("@")[1].lower() not in ALLOWED_EMAIL_DOMAINS:
        raise HTTPException(status_code=400, detail=f"Please use an email from: {', '.join(ALLOWED_EMAIL_DOMAINS)}")
    with sign_up_try(address):
        user_id = create_or_confirm_account(user_data.email, user_data.password, user_data.full_name, address)
    if execute_query_one("SELECT 1 FROM campus_circle.users WHERE id = %s", (user_id,)):
        raise HTTPException(status_code=400, detail="You already signed up for this school. Please log in.")
    return user_id


def _add_user(run, user_id: str, email: str, role: str) -> None:
    run("""INSERT INTO campus_circle_auth.users (id, email, email_confirmed_at) VALUES (%s, %s, now())
           ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email""", (user_id, email))
    run("INSERT INTO campus_circle.users (id, role, approval_status) VALUES (%s, %s, 'pending')", (user_id, role))


@router.post("/register/parent", status_code=201)
def register_parent(user_data: ParentCreate, request: Request):
    school_for_code(user_data.join_code, client_address(request))
    user_id = _sign_up(user_data, client_address(request))
    with transaction() as run:
        _add_user(run, user_id, user_data.email, "parent")
        run("""INSERT INTO campus_circle.parents (id, email, full_name, phone) VALUES (%s, %s, %s, %s)
               ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone""",
            (user_id, user_data.email, user_data.full_name, user_data.phone))
    return {"message": "Signed up. The school will check your details."}


@router.post("/register/student", status_code=201)
def register_student(user_data: StudentCreate, request: Request):
    school_for_code(user_data.join_code, client_address(request))
    check_student(user_data.dob, user_data.parent_email, user_data.email)
    check_grade(user_data.school_id, user_data.class_id)
    user_id = _sign_up(user_data, client_address(request))
    with transaction() as run:
        _add_user(run, user_id, user_data.email, "student")
        run("""INSERT INTO campus_circle.students
                 (id, auth_user_id, email, full_name, dob, school_id, class_id, parent_email, approval_status)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending')
               ON CONFLICT (id) DO UPDATE SET auth_user_id = EXCLUDED.auth_user_id, email = EXCLUDED.email,
                 full_name = EXCLUDED.full_name, dob = EXCLUDED.dob, school_id = EXCLUDED.school_id, class_id = EXCLUDED.class_id,
                 parent_email = EXCLUDED.parent_email, approval_status = 'pending',
                 parent_consent = NULL, parent_consent_by = NULL, parent_consent_at = NULL""",
            (user_id, user_id, user_data.email, user_data.full_name, user_data.dob, user_data.school_id,
             user_data.class_id, user_data.parent_email))
    return {"message": "Signed up. The school will check your details."}


def guest_profile(user_id: str) -> dict | None:
    """Someone from a school that doesn't use CampusCircle. They belong to no school here."""
    row = execute_query_one_public("SELECT id, email, full_name, phone FROM public.guests WHERE id = %s", (user_id,))
    return dict(row) if row else None


@router.post("/register/guest", status_code=201)
def register_guest(user_data: GuestCreate, request: Request):
    """No join code and no approval: a guest account opens nothing except applying for open events."""
    address = client_address(request)
    with sign_up_try(address, guest=True):
        user_id = create_or_confirm_account(user_data.email, user_data.password, user_data.full_name, address)
    execute_query_public(
        """INSERT INTO public.guests (id, email, full_name, phone) VALUES (%s, %s, %s, %s)
           ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone""",
        (user_id, user_data.email, user_data.full_name, user_data.phone))
    return {"message": "Signed up. You can now apply for open events."}


@router.get("/me/schools")
def my_schools(_: dict = Depends(get_current_user)):
    return schools_and_grades()


def _me(user: dict) -> dict:
    row = execute_query_one("SELECT id, role, approval_status FROM campus_circle.users WHERE id = %s", (user["sub"],))
    if not row:
        raise HTTPException(status_code=404, detail="You are not signed up for this school.")
    return dict(row)


@router.get("/me/application")
def my_application(user: dict = Depends(get_current_user)):
    """What a person sees about their own application. Admin notes and checks stay with the school."""
    me = _me(user)
    last = execute_query_one(
        """SELECT message, created_at FROM campus_circle.approval_history
           WHERE user_id = %s AND action <> 'reply' ORDER BY id DESC LIMIT 1""", (me["id"],))
    out = {"status": me["approval_status"], "role": me["role"], "message": (last or {}).get("message")}
    if me["role"] == "student":
        s = execute_query_one(
            "SELECT full_name, dob, school_id, class_id, parent_email, parent_consent FROM campus_circle.students WHERE id = %s",
            (me["id"],)) or {}
        out.update(s, needs_parent=bool(s.get("dob")) and age_on(s["dob"]) < ADULT_AGE)
    return out


@router.post("/me/application")
def update_my_application(data: ApplicationUpdate, user: dict = Depends(get_current_user)):
    """Correct the details or answer the school's question, while waiting."""
    me = _me(user)
    if me["approval_status"] not in ("pending", "more_info"):
        raise HTTPException(status_code=400, detail="Your application is already decided.")
    if me["role"] == "student":
        old = execute_query_one("SELECT * FROM campus_circle.students WHERE id = %s", (me["id"],))
        new = {k: v for k, v in data.dict(exclude={"reply"}, exclude_unset=True).items() if v is not None}
        merged = {**old, **new}
        if new:
            check_student(merged["dob"], merged["parent_email"], user.get("email") or "")
            check_grade(str(merged["school_id"] or "") or None, str(merged["class_id"] or "") or None)
    with transaction() as run:
        if me["role"] == "student" and new:
            # Another parent or date of birth means the earlier answer no longer counts.
            asks_again = old["parent_consent"] == "refused" or (merged["parent_email"] or "").lower() != (old["parent_email"] or "").lower() or merged["dob"] != old["dob"]
            run("""UPDATE campus_circle.students SET full_name = %s, dob = %s, school_id = %s, class_id = %s, parent_email = %s,
                     parent_consent = CASE WHEN %s THEN NULL ELSE parent_consent END, updated_at = now() WHERE id = %s""",
                (merged["full_name"], merged["dob"], merged["school_id"], merged["class_id"], merged["parent_email"],
                 asks_again, me["id"]))
            run("UPDATE campus_circle.students SET approval_status = 'pending' WHERE id = %s", (me["id"],))
        run("UPDATE campus_circle.users SET approval_status = 'pending', updated_at = now() WHERE id = %s", (me["id"],))
        run("INSERT INTO campus_circle.approval_history (user_id, action, message, actor_id) VALUES (%s, 'reply', %s, %s)",
            (me["id"], data.reply or "Details updated", me["id"]))
    return my_application(user)


def _parent_email(user: dict) -> str:
    if _me(user)["role"] != "parent" or not user.get("email"):
        raise HTTPException(status_code=403, detail="Only for parents.")
    return user["email"].lower()


@router.get("/me/consents")
def consents_to_give(user: dict = Depends(get_current_user)):
    """Students under 18 who named this parent and still need an answer."""
    me = _me(user)
    if me["role"] != "parent":
        return []
    return execute_query(
        """SELECT s.id, s.full_name, s.dob, s.email, sch.name AS school_name, c.name AS class_name
           FROM campus_circle.students s JOIN campus_circle.users u ON u.id = s.id
           LEFT JOIN campus_circle.schools sch ON sch.id = s.school_id LEFT JOIN campus_circle.classes c ON c.id = s.class_id
           WHERE lower(s.parent_email) = %s AND s.parent_consent IS NULL AND u.approval_status IN ('pending', 'more_info')
             AND s.dob > current_date - interval '18 years'
           ORDER BY s.full_name""", (_parent_email(user),))


@router.post("/me/consents/{student_id}")
def give_consent(student_id: str, answer: ConsentAnswer, user: dict = Depends(get_current_user)):
    email = _parent_email(user)
    with transaction() as run:
        rows = run(
            """UPDATE campus_circle.students SET parent_consent = %s, parent_consent_by = %s, parent_consent_at = now()
               WHERE id::text = %s AND lower(parent_email) = %s AND parent_consent IS NULL AND approval_status <> 'approved'
               RETURNING id""",
            ("given" if answer.agree else "refused", user["sub"], student_id, email))
        if not rows:
            raise HTTPException(status_code=404, detail="Nothing to approve for this student.")
        if answer.agree:
            run("INSERT INTO campus_circle.parent_students (parent_id, student_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (user["sub"], student_id))
    return {"consent": "given" if answer.agree else "refused"}
