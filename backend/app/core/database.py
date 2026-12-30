import threading
import time

import psycopg2
from psycopg2.extras import RealDictCursor
from contextlib import contextmanager
from app.core.config import (
    SUPABASE_DB_HOST,
    SUPABASE_DB_PORT,
    SUPABASE_DB_NAME,
    SUPABASE_DB_USER,
    SUPABASE_DB_PASSWORD,
    SUPABASE_DB_SSLMODE,
)
from app.core.tenant import get_current_tenant

# Database connection: entirely from env. No host resolution or infra logic in app.
DB_CONFIG = {
    "host": (SUPABASE_DB_HOST or "db").strip(),
    "port": int(SUPABASE_DB_PORT or 5432),
    "database": SUPABASE_DB_NAME or "postgres",
    "user": SUPABASE_DB_USER or "postgres",
    "password": SUPABASE_DB_PASSWORD or "postgres",
}
if SUPABASE_DB_SSLMODE:
    DB_CONFIG["sslmode"] = SUPABASE_DB_SSLMODE.strip()
# Give up on a dead connection instead of hanging (e.g. after the computer slept).
DB_CONFIG.update(connect_timeout=10, keepalives_idle=30, keepalives_interval=10, keepalives_count=3, tcp_user_timeout=15000)

# Opening a connection to a remote database is slower than most queries, so keep a few for reuse.
MAX_IDLE_CONNECTIONS = 5
MAX_IDLE_SECONDS = 60
_idle = []  # (connection, time it was returned), newest last
_idle_lock = threading.Lock()


def _take_connection():
    stale = []
    conn = None
    with _idle_lock:
        # Wall-clock time on purpose: it keeps counting while the computer sleeps.
        oldest_ok = time.time() - MAX_IDLE_SECONDS
        while _idle and conn is None:
            candidate, returned_at = _idle.pop()
            if returned_at >= oldest_ok:
                conn = candidate
            else:
                stale.append(candidate)
    for old in stale:
        old.close()
    return conn or psycopg2.connect(**DB_CONFIG)


def _return_connection(conn):
    try:
        if not conn.closed:
            conn.rollback()  # drop anything uncommitted; does nothing when there is no open transaction
    except psycopg2.Error:
        conn.close()
    if conn.closed:
        return
    with _idle_lock:
        if len(_idle) < MAX_IDLE_CONNECTIONS:
            _idle.append((conn, time.time()))
            return
    conn.close()


def _apply_tenant_schema(query: str) -> str:
    """Replace campus_circle/campus_circle_auth with current tenant schemas if set."""
    tenant = get_current_tenant()
    if not tenant:
        return query
    return (
        query.replace("campus_circle.", tenant["schema_app"] + ".")
        .replace("campus_circle_auth.", tenant["schema_auth"] + ".")
    )


@contextmanager
def get_db_connection():
    """Get a database connection; it goes back for reuse afterwards. Uncommitted work is dropped."""
    conn = _take_connection()
    try:
        yield conn
    finally:
        _return_connection(conn)


def execute_query(query, params=None):
    """Execute a query and return results as list of dicts. Uses current tenant schema if set."""
    query = _apply_tenant_schema(query)
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(query, params)
            if cur.description:
                results = cur.fetchall()
                conn.commit()
                return results
            conn.commit()
            return []


@contextmanager
def transaction():
    """Several statements that succeed or fail together. Yields run(query, params) -> list of rows."""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            def run(query, params=None):
                cur.execute(_apply_tenant_schema(query), params)
                return cur.fetchall() if cur.description else []
            yield run
        conn.commit()


def execute_query_one(query, params=None):
    """Execute a query and return single result as dict."""
    results = execute_query(query, params)
    return results[0] if results else None


def execute_query_public(query, params=None):
    """Execute a query without tenant schema substitution (e.g. public.tenants)."""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(query, params)
            if cur.description:
                results = cur.fetchall()
                conn.commit()
                return results
            conn.commit()
            return []


def execute_query_one_public(query, params=None):
    """Execute a query without tenant substitution; return single row or None."""
    results = execute_query_public(query, params)
    return results[0] if results else None


def execute_query_in_schema(schema_app: str, schema_auth: str, query: str, params=None):
    """Execute query with explicit tenant schemas (bypasses context). Use for tenant-scoped admin queries."""
    q = query.replace("campus_circle.", schema_app + ".").replace("campus_circle_auth.", schema_auth + ".")
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(q, params)
            if cur.description:
                results = cur.fetchall()
                conn.commit()
                return results
            conn.commit()
            return []


def execute_query_one_in_schema(schema_app: str, schema_auth: str, query: str, params=None):
    """Execute query with explicit tenant schemas; return single row or None."""
    results = execute_query_in_schema(schema_app, schema_auth, query, params)
    return results[0] if results else None


def user_exists_in_schema(schema_app: str, user_id: str) -> bool:
    """Check if user_id exists in the given tenant's users table (for tenant access)."""
    from psycopg2 import sql
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql.SQL("SELECT 1 FROM {}.users WHERE id = %s").format(sql.Identifier(schema_app)),
                (user_id,),
            )
            row = cur.fetchone()
            conn.commit()
            return row is not None
