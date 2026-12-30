"""
Set request tenant from X-Tenant header or user's default, and keep out people the school hasn't approved yet.
"""
import logging
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from app.core.database import execute_query_one
from app.core.membership import may_use
from app.core.tenant import set_current_tenant
from app.core.tenant_resolution import is_super_admin, resolve_tenant

logger = logging.getLogger(__name__)

# Fallback when no tenants in DB (e.g. before migrations)
DEFAULT_TENANT = {
    "slug": "demo-circle",
    "schema_app": "campus_circle",
    "schema_auth": "campus_circle_auth",
    "name": "Demo-Circle",
    "id": None,
    "is_internal": True,
    "settings": {},
}


class TenantMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        user = getattr(request.state, "user", None)
        user_id = (user.get("sub") or user.get("id")) if user else None
        x_tenant = request.headers.get("X-Tenant") or request.headers.get("x-tenant")
        try:
            tenant = resolve_tenant(x_tenant, user_id)
        except Exception as e:
            logger.exception("Tenant resolution failed (DB or config): %s", e)
            tenant = None
        if not tenant:
            tenant = DEFAULT_TENANT
        request.state.tenant = tenant
        set_current_tenant(tenant)
        try:
            if user_id:
                refused = self._refuse_waiting(request, user_id)
                if refused:
                    return refused
            return await call_next(request)
        finally:
            set_current_tenant(None)

    @staticmethod
    def _refuse_waiting(request: Request, user_id: str):
        """Every route is closed to people who aren't approved, so a new route can't forget to check."""
        try:
            row = execute_query_one("SELECT approval_status FROM campus_circle.users WHERE id = %s", (user_id,))
            status = row["approval_status"] if row else None
            if may_use(request.method, request.url.path, status) or is_super_admin(user_id):
                return None
        except Exception as e:
            logger.exception("Could not check approval: %s", e)
            return JSONResponse({"detail": "Database temporarily unavailable. Please try again."}, status_code=503)
        detail = {
            None: "You are not signed up for this school.",
            "declined": "The school did not approve this account.",
        }.get(status, "Your account is waiting for the school's approval.")
        return JSONResponse({"detail": detail}, status_code=403)
