from fastapi import Depends, HTTPException
from app.auth.dependencies import get_current_user
from app.core.database import execute_query_one
from app.core.tenant_resolution import is_super_admin

def self_signup_role(user_metadata: dict | None) -> str:
    """
    Role for an account that isn't linked to a school yet. People write their own sign-up metadata,
    so it may only choose between the two roles anyone can register for; admins are made by admins.
    """
    role = (user_metadata or {}).get("role")
    return role if role in ("parent", "student") else "student"


def require_school_member(user: dict = Depends(get_current_user)) -> str:
    """
    Let in only people of the current school, and return their role there.
    The role comes from the school's own users table: `role` in the Supabase user is always "authenticated".
    """
    user_id = user.get("sub") or user.get("id")
    if is_super_admin(user_id):
        return "admin"
    row = execute_query_one("SELECT role FROM campus_circle.users WHERE id = %s", (user_id,))
    if not row:
        raise HTTPException(status_code=403, detail="Events are only for people of this school.")
    return row["role"]


def RoleChecker(allowed_roles: list[str]):
    async def get_current_user_role(user: dict = Depends(get_current_user)):
        import logging
        logger = logging.getLogger(__name__)

        user_id = user.get("sub") or user.get("id")
        if not user_id:
            logger.error(f"RoleChecker: User ID not found in token. User dict: {user}")
            raise HTTPException(status_code=401, detail="User ID not found in token")

        try:
            # Super admins (in public.super_admins, not in tenant user list) have admin in every tenant
            if "admin" in allowed_roles and is_super_admin(user_id):
                return user

            # Else check role in current tenant's schema (Tenant Admin must be in that tenant's users table)
            user_row = execute_query_one(
                "SELECT role FROM campus_circle.users WHERE id = %s",
                (user_id,)
            )

            if not user_row:
                logger.error(f"RoleChecker: User {user_id} not found in current tenant")
                raise HTTPException(status_code=403, detail="User not found in database")

            user_role = user_row.get("role")
            if not user_role:
                raise HTTPException(status_code=403, detail="User role not found in database")

            if user_role not in allowed_roles:
                raise HTTPException(status_code=403, detail=f"User with role '{user_role}' is not authorized. Required roles: {', '.join(allowed_roles)}")

            return user
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"RoleChecker: Error checking role: {str(e)}")
            raise HTTPException(status_code=500, detail=f"Error checking user role: {str(e)[:100]}")

    return get_current_user_role
