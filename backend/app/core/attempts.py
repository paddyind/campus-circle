"""Limits on tries to log in, sign up and guess join codes. Counted in the database (007_attempt_limits.sql)."""
import hashlib
import ipaddress
import logging
import uuid
from contextlib import contextmanager

import psycopg2
from fastapi import HTTPException, Request

from app.core.config import TRUSTED_PROXIES
from app.core.database import execute_query_one_public, execute_query_public

logger = logging.getLogger(__name__)

# (tries, minutes). Many people can share one address, e.g. a school's Wi-Fi, so those limits are higher.
WRONG_PASSWORDS_PERSON = (5, 15)  # one email from one address
WRONG_PASSWORDS_EMAIL = (30, 60)  # one email from anywhere. High, or a stranger could easily lock someone out
WRONG_PASSWORDS_ADDRESS = (50, 15)  # one address trying many emails
WRONG_CODES_ADDRESS = (50, 15)
SIGN_UPS_ADDRESS = (200, 60)
GUEST_SIGN_UPS_ADDRESS = (30, 60)  # no join code needed, so easier to misuse


def client_address(request: Request) -> str:
    """The caller's network address. X-Forwarded-For counts only behind our own proxies: anyone can write one."""
    address = request.client.host if request.client else ""
    hops = [h.strip() for h in ",".join(request.headers.getlist("X-Forwarded-For")).split(",") if h.strip()]
    if TRUSTED_PROXIES and len(hops) >= TRUSTED_PROXIES:
        address = hops[-TRUSTED_PROXIES]
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    # One home or phone gets a whole /64 of IPv6 addresses
    return str(ipaddress.ip_network(f"{ip}/64", strict=False)) if ip.version == 6 else str(ip)


def _key(kind: str, *parts: str) -> str:
    # Hashed, so the table is no list of who tried to log in from where
    return f"{kind}:{hashlib.sha256(chr(0).join(parts).encode()).hexdigest()[:32]}"


def _take(batch: str, rules: list[tuple[str, tuple[int, int]]]) -> int:
    try:
        row = execute_query_one_public(
            "SELECT public.take_attempt(%s, %s, %s, %s) AS wait",
            (batch, [key for key, _ in rules], [limit for _, (limit, _) in rules], [minutes for _, (_, minutes) in rules]))
        return row["wait"]
    except psycopg2.errors.UndefinedFunction:
        logger.error("Tries are NOT limited: run ./infra/scripts/run.sh db migrate (007_attempt_limits.sql)")
        return 0


def _forget(batch: str, key: str = "") -> None:
    try:
        execute_query_public("DELETE FROM public.attempts WHERE batch = %s OR key = %s", (batch, key))
    except psycopg2.Error as e:
        # The person's request itself went fine; at worst one try too many stays counted
        logger.warning(f"Could not clear tries: {e}")


@contextmanager
def _limited(what: str, rules: list, clear: str = "", count_success: bool = False):
    """Runs the block if there are tries left. A 4xx error raised in it counts as a wrong try; our own failures don't."""
    batch = str(uuid.uuid4())
    wait = _take(batch, rules)
    if wait:
        minutes = (wait + 59) // 60
        logger.warning(f"Limit reached: {what}")
        raise HTTPException(
            status_code=429, headers={"Retry-After": str(wait)},
            detail=f"Too many {what}. Please try again in {minutes} minute{'' if minutes == 1 else 's'}.")
    try:
        yield
    except HTTPException as e:
        if e.status_code >= 500 or e.status_code == 429:
            _forget(batch)
        raise
    except Exception:
        _forget(batch)
        raise
    if not count_success:
        _forget(batch, clear)


def password_try(email: str, address: str):
    """Around every check of a password. The right one clears the person's earlier mistakes."""
    email = email.strip().lower()
    person = _key("person", email, address)
    return _limited("wrong passwords", [
        (person, WRONG_PASSWORDS_PERSON), (_key("email", email), WRONG_PASSWORDS_EMAIL),
        (_key("password-address", address), WRONG_PASSWORDS_ADDRESS)], clear=person)


def code_try(address: str):
    return _limited("wrong join codes", [(_key("code-address", address), WRONG_CODES_ADDRESS)])


def sign_up_try(address: str, guest: bool = False):
    """Counts successful sign-ups too."""
    kind, limit = ("guest-address", GUEST_SIGN_UPS_ADDRESS) if guest else ("sign-up-address", SIGN_UPS_ADDRESS)
    return _limited("sign-ups from this network", [(_key(kind, address), limit)], count_success=True)
