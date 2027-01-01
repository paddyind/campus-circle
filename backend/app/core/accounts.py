"""Sign-in accounts in Supabase."""
import requests
from fastapi import HTTPException

from app.core.attempts import password_try
from app.core.config import SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL
from app.core.service_errors import SERVICE_UNAVAILABLE_MESSAGE, TOO_MANY_MESSAGE


def _post(path: str, key: str, body: dict) -> requests.Response:
    try:
        r = requests.post(f"{SUPABASE_URL}/auth/v1/{path}", json=body, timeout=10,
                          headers={"apikey": key, "Authorization": f"Bearer {key}"})
    except requests.exceptions.RequestException:
        raise HTTPException(status_code=503, detail=SERVICE_UNAVAILABLE_MESSAGE)
    if r.status_code == 429:
        raise HTTPException(status_code=429, detail=TOO_MANY_MESSAGE)
    if r.status_code >= 500:
        raise HTTPException(status_code=503, detail=SERVICE_UNAVAILABLE_MESSAGE)
    return r


def _error(r: requests.Response) -> tuple[str, str]:
    try:
        body = r.json()
    except ValueError:
        body = {}
    return body.get("error_code") or "", body.get("msg") or body.get("message") or "Please try again."


def create_or_confirm_account(email: str, password: str, full_name: str, address: str) -> str:
    """
    Make a sign-in account and return its id. If the email already has one (someone can belong to two schools),
    the password must be right: otherwise anyone could sign up in another person's name.
    """
    r = _post("admin/users", SUPABASE_SERVICE_ROLE_KEY, {
        "email": email, "password": password, "email_confirm": True, "user_metadata": {"full_name": full_name},
    })
    if r.status_code in (200, 201):
        return r.json()["id"]
    code, message = _error(r)
    if code not in ("email_exists", "user_already_exists") and "already been registered" not in message:
        raise HTTPException(status_code=400, detail=f"Could not create the account: {message[:200]}")

    # The same limit as logging in, or this would be a way around it
    with password_try(email, address):
        r = _post("token?grant_type=password", SUPABASE_ANON_KEY, {"email": email, "password": password})
        if r.status_code != 200:
            raise HTTPException(status_code=400, detail="This email already has an account. Use the password of that account.")
    return r.json()["user"]["id"]
