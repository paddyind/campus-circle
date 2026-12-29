from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from app.core.config import SUPABASE_URL, SUPABASE_ANON_KEY
from app.core.service_errors import SERVICE_UNAVAILABLE_MESSAGE
import requests
import logging

logger = logging.getLogger(__name__)


def _error(status_code: int, detail: str) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status_code)


class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Allow OPTIONS requests to pass through
        if request.method == "OPTIONS":
            return await call_next(request)

        # Skip auth for public paths
        public_paths = ["/", "/api", "/api/", "/docs", "/openapi.json", "/redoc"]
        # Allow GET for list and single event only (public viewing); require auth for /registrations and other sub-routes
        if request.method == "GET" and request.url.path.startswith("/api/events"):
            if "/registrations" not in request.url.path and request.url.path != "/api/events/schools/":
                return await call_next(request)
        # Allow POST requests to user registration and login (public)
        if request.url.path.startswith("/api/users/register") or request.url.path == "/api/users/login":
            return await call_next(request)
        if request.url.path in public_paths:
            return await call_next(request)

        # Errors are returned, not raised: an exception raised in middleware becomes a 500.
        scheme, _, token = request.headers.get("Authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            return _error(401, "Not authenticated. Please log in.")

        # Supabase is the only judge of whether a token is genuine. Never fall back to reading an
        # unverified token: anyone can write one that claims to be any user.
        try:
            verify_response = requests.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={"Authorization": f"Bearer {token.strip()}", "apikey": SUPABASE_ANON_KEY},
                timeout=5,
            )
        except requests.exceptions.RequestException as e:
            logger.warning(f"Supabase API unreachable: {e}")
            return _error(503, SERVICE_UNAVAILABLE_MESSAGE)

        if verify_response.status_code == 429 or verify_response.status_code >= 500:
            logger.warning(f"Supabase could not verify a token: {verify_response.status_code}")
            return _error(503, SERVICE_UNAVAILABLE_MESSAGE)

        user_data = verify_response.json() if verify_response.status_code == 200 else {}
        if not user_data.get("id"):
            logger.info(f"Token rejected by Supabase: {verify_response.status_code}")
            return _error(401, "Your session is invalid or has expired. Please log in again.")

        request.state.user = {**user_data, "sub": user_data["id"]}
        return await call_next(request)
