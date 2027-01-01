"""Tell "Supabase or the database can't be reached" apart from other errors."""
import httpx
import psycopg2
import requests

SERVICE_UNAVAILABLE_MESSAGE = (
    "CampusCircle can't reach its database right now, so signing in isn't possible. "
    "Your password is not the problem. If you run this site, check in the Supabase "
    "dashboard whether the project is paused; otherwise please try again later."
)

# Supabase has its own limit, for all logins together
TOO_MANY_MESSAGE = "Too many people are signing in right now. Please try again in a few minutes."

_UNREACHABLE = (
    httpx.TransportError,
    psycopg2.OperationalError,
    requests.exceptions.ConnectionError,
    requests.exceptions.Timeout,
)


def is_service_unavailable(error: BaseException) -> bool:
    """True when the error means Supabase (sign-in or Postgres) is down, paused or unreachable."""
    if isinstance(error, _UNREACHABLE):
        return True
    # supabase_auth errors carry `status`; AuthUnknownError wraps the HTTP error instead.
    status = getattr(error, "status", None)
    if status is None:
        response = getattr(getattr(error, "original_error", None), "response", None)
        status = getattr(response, "status_code", None)
    return isinstance(status, int) and status >= 500
