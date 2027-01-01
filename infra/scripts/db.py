#!/usr/bin/env python3
"""
Campus Circle database: run migrations and manage DB using .env credentials.
Use this to apply schema/seed to Supabase or local Postgres without opening SQL editor.

Usage:
  ./infra/scripts/run.sh db migrate   # Run 001–007 (idempotent). run.sh uses .venv + backend/requirements.txt.
  ./infra/scripts/run.sh db setup     # Migrate + create demo users (Demo-Circle, Demo-BHIS) + super admin (one-time/fresh install).
  ./infra/scripts/run.sh db demo-dates  # Move the demo events so they are upcoming again (demo events only).
  ./infra/scripts/run.sh db reset     # Drop app schemas, then run 001–007 (fresh DB).
  ./infra/scripts/run.sh db backup    # Dump all tenants + sign-in accounts to database/backup/ (needs Docker)
  ./infra/scripts/run.sh db restore <path>   # Put a daily backup folder or a .dump back (asks first), or run a .sql file
"""

import os
import sys
import subprocess
from pathlib import Path

# Repo root: infra/scripts -> infra -> project root
SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent
# Schema/seed SQL files live in database/ (optional when no migration data)
DATABASE_DIR = PROJECT_ROOT / "database"
BACKUPS_DIR = PROJECT_ROOT / "database" / "backup"
# pg_dump must be at least as new as the server (Supabase runs Postgres 17).
PG_IMAGE = "postgres:17-alpine"
# Where the backend keeps uploaded event files (docker-compose.yml)
FILES_VOLUME = "campus-circle_campus_circle_storage"
# Every tenant (campus_*), the tenant registry (public) and the Supabase sign-in accounts (auth).
BACKUP_SCHEMAS = ("campus_*", "public", "auth")

def load_env():
    env_file = PROJECT_ROOT / ".env"
    if not env_file.exists():
        print("Error: .env not found in project root.")
        sys.exit(1)
    with open(env_file) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

def get_conn_params():
    load_env()
    return {
        "host": os.environ.get("SUPABASE_DB_HOST", "localhost"),
        "port": os.environ.get("SUPABASE_DB_PORT", "5432"),
        "dbname": os.environ.get("SUPABASE_DB_NAME", "postgres"),
        "user": os.environ.get("SUPABASE_DB_USER", "postgres"),
        "password": os.environ.get("SUPABASE_DB_PASSWORD", ""),
    }

def run_sql_file(conn, filepath):
    with open(filepath) as f:
        sql = f.read()
    with conn.cursor() as cur:
        try:
            cur.execute(sql)
            conn.commit()
        except Exception as e:
            conn.rollback()
            print(f"Error executing {filepath}: {e}")
            raise

def run_migrations(conn, paths_only=False):
    order = ["001_schema.sql", "002_seed.sql", "003_tenants_multitenancy.sql", "004_event_resources_and_features.sql",
             "005_membership_approval.sql", "006_inter_school_events.sql", "007_attempt_limits.sql"]
    for name in order:
        path = DATABASE_DIR / name
        if not path.exists():
            continue
        if paths_only:
            yield path
            continue
        print(f"Running {name}...")
        run_sql_file(conn, path)
    if not paths_only:
        print("Migrations done.")

def _require_psycopg2():
    try:
        import psycopg2
        return psycopg2
    except ImportError:
        venv_py = PROJECT_ROOT / ".venv" / "bin" / "python3"
        if venv_py.exists():
            print("psycopg2 not found. Re-running with project venv...")
            os.chdir(PROJECT_ROOT)
            os.execv(venv_py, [str(venv_py)] + sys.argv)
        print("psycopg2 not found. Install it using a project venv:")
        print("  python3 -m venv .venv")
        print("  .venv/bin/pip install -r backend/requirements.txt")
        print("Then run:  ./infra/scripts/run.sh db migrate")
        print("Or from project root:  ./infra/scripts/migrate.sh")
        sys.exit(1)

def migrate():
    psycopg2 = _require_psycopg2()
    p = get_conn_params()
    print(f"Connecting to {p['host']}:{p['port']}/{p['dbname']}...")
    conn = psycopg2.connect(**p)
    try:
        for path in run_migrations(conn, paths_only=True):
            print(f"Running {path.name}...")
            run_sql_file(conn, path)
        print("Done.")
    finally:
        conn.close()

def reset():
    psycopg2 = _require_psycopg2()
    p = get_conn_params()
    if p["host"] not in ("localhost", "127.0.0.1"):
        print(f"This DELETES every school's data in {p['host']}. For development use ./infra/scripts/sandbox.sh fresh instead.")
        if input('Type "delete everything" to continue: ').strip() != "delete everything":
            print("Cancelled; nothing was changed.")
            sys.exit(1)
    print(f"Connecting to {p['host']}:{p['port']}/{p['dbname']}...")
    conn = psycopg2.connect(**p)
    try:
        conn.autocommit = True
        print("Dropping app schemas (campus_circle, campus_bhis, and auth)...")
        with conn.cursor() as cur:
            cur.execute('DROP SCHEMA IF EXISTS "campus-circle" CASCADE;')
            cur.execute("DROP SCHEMA IF EXISTS campus_circle CASCADE;")
            cur.execute("DROP SCHEMA IF EXISTS campus_circle_auth CASCADE;")
            cur.execute("DROP SCHEMA IF EXISTS campus_bhis CASCADE;")
            cur.execute("DROP SCHEMA IF EXISTS campus_bhis_auth CASCADE;")
        conn.autocommit = False
        for path in run_migrations(conn, paths_only=True):
            print(f"Running {path.name}...")
            run_sql_file(conn, path)
        print("Done.")
    finally:
        conn.close()

def _pg_tool(p, args, stdin=None, stdout=None, mount=None):
    """Run a Postgres tool from Docker, so nothing needs installing and it is new enough for Supabase."""
    env = os.environ.copy()
    env["PGPASSWORD"] = p["password"]
    env["PGSSLMODE"] = os.environ.get("SUPABASE_DB_SSLMODE") or "prefer"
    host = "host.docker.internal" if p["host"] in ("localhost", "127.0.0.1") else p["host"]
    env.update(PGHOST=host, PGPORT=p["port"], PGUSER=p["user"], PGDATABASE=p["dbname"])
    cmd = ["docker", "run", "--rm", "-i", "--add-host", "host.docker.internal:host-gateway"]
    # Names only: Docker reads the values from env, so the password never shows in a process list.
    for name in ("PGHOST", "PGPORT", "PGUSER", "PGDATABASE", "PGPASSWORD", "PGSSLMODE"):
        cmd += ["-e", name]
    if mount:
        cmd += ["-v", f"{mount}:/backup:ro"]
    try:
        return subprocess.run(cmd + [PG_IMAGE] + args, env=env, stdin=stdin, stdout=stdout).returncode
    except FileNotFoundError:
        print("Docker is not installed. Backup and restore need it.")
        return 1

def backup():
    p = get_conn_params()
    # Set CAMPUS_BACKUP_DIR in .env to keep backups somewhere else.
    folder = Path(os.environ.get("CAMPUS_BACKUP_DIR") or BACKUPS_DIR).expanduser()
    folder.mkdir(parents=True, exist_ok=True)
    from datetime import datetime
    path = folder / f"backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.dump"
    partial = path.with_name(path.name + ".partial")
    print(f"Backing up {p['host']}/{p['dbname']}...")
    args = ["pg_dump", "-Fc", "--no-owner"]
    for schema in BACKUP_SCHEMAS:
        args += ["-n", schema]
    # The file holds personal data and password hashes: only this user may read it.
    with os.fdopen(os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as out:
        code = _pg_tool(p, args, stdout=out)
    if code != 0:
        partial.unlink()
        print("Backup failed; no file was kept. Check that Docker is running and the database is reachable")
        print("(a free Supabase project pauses when idle: resume it in the Supabase dashboard).")
        sys.exit(1)
    partial.rename(path)
    print(f"Backup written to {path} ({path.stat().st_size // 1024} KB)")
    print("It contains personal data: keep it private and never commit it.")

def _restore_list(listing):
    """Pick what to restore: the app's data, not Supabase's own sign-in schema or the built-in public schema."""
    keep = []
    for line in listing.splitlines():
        # "<id>; <oid> <oid> <TYPE...> <schema> <name> <owner>"
        fields = line.split()
        if line.startswith(";") or len(fields) < 5:
            continue
        if "auth" in fields[3:-1] or " SCHEMA - public " in line or " SCHEMA public " in line:
            continue
        keep.append(line)
    return "\n".join(keep) + "\n"

def restore(path_arg, yes=False):
    # A daily backup is a folder: the database and the event files together
    files = None
    if path_arg and os.path.isdir(path_arg):
        files = Path(path_arg).resolve() / "files.tar.gz"
        path_arg = os.path.join(path_arg, "database.dump")
    if not path_arg or not os.path.isfile(path_arg) or (files and not files.is_file()):
        print("Usage: ./infra/scripts/run.sh db restore <path-to-backup> [--yes]")
        sys.exit(1)
    p = get_conn_params()
    path = Path(path_arg).resolve()
    is_dump = path.suffix == ".dump"
    print(f"About to restore {path.parent.name}/{path.name} into {p['host']}/{p['dbname']} (user {p['user']}).")
    if is_dump:
        print("This REPLACES the current CampusCircle data with the backup. Sign-in accounts are not touched.")
    if files:
        print("Event files from the backup are put back too. Files added since then stay.")
    if not yes and input('Type "restore" to continue: ').strip() != "restore":
        print("Cancelled; nothing was changed.")
        sys.exit(1)
    if is_dump:
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            full = Path(tmp) / "full.list"
            with open(full, "wb") as out:
                code = _pg_tool(p, ["pg_restore", "-l", f"/backup/{path.name}"], stdout=out, mount=path.parent)
            if code == 0:
                chosen = Path(tmp) / "chosen.list"
                chosen.write_text(_restore_list(full.read_text()))
                with open(chosen, "rb") as list_in:
                    # One transaction: if anything fails, the database stays as it was.
                    code = _pg_tool(p, [
                        "pg_restore", "-d", p["dbname"], "-L", "/dev/stdin", "--clean", "--if-exists",
                        "--no-owner", "--no-privileges", "--single-transaction", f"/backup/{path.name}",
                    ], stdin=list_in, mount=path.parent)
    else:
        with open(path, "rb") as sql:
            code = _pg_tool(p, ["psql", "-v", "ON_ERROR_STOP=1", "-f", "-"], stdin=sql)
    if code != 0:
        print("Restore failed." + (" Nothing was changed." if is_dump else ""))
        sys.exit(1)
    if files:
        volume = os.environ.get("CAMPUS_FILES_VOLUME") or FILES_VOLUME
        code = subprocess.run(["docker", "run", "--rm", "-v", f"{volume}:/files", "-v", f"{files.parent}:/backup:ro",
                               PG_IMAGE, "tar", "-C", "/files", "-xzf", "/backup/files.tar.gz"]).returncode
        if code != 0:
            print("The database is restored, but the event files are not. Run the same command again.")
            sys.exit(1)
    print("Restore done.")

def demo_dates():
    """Move the demo events so the first one is a week from today, keeping their times and spacing."""
    psycopg2 = _require_psycopg2()
    p = get_conn_params()
    conn = psycopg2.connect(**p)
    try:
        with conn, conn.cursor() as cur:
            # Only the events from 002_seed.sql and 003_tenants_multitenancy.sql, by id
            for schema, ids in (("campus_circle", "660e8400-e29b-41d4-a716-44665544000%"),
                                ("campus_bhis", "c33e8400-e29b-41d4-a716-44665544000%")):
                cur.execute(f"""
                    WITH s AS (SELECT (current_date + 7 - min(start_time)::date) * interval '1 day' AS shift
                               FROM {schema}.events WHERE id::text LIKE %(ids)s)
                    UPDATE {schema}.events SET start_time = start_time + shift, end_time = end_time + shift,
                      registration_cancellation_cutoff = registration_cancellation_cutoff + shift
                    FROM s WHERE id::text LIKE %(ids)s""", {"ids": ids})
                print(f"{schema}: moved {cur.rowcount} demo events")
    finally:
        conn.close()

def setup():
    """Run migrate, then create demo users (Demo-Circle + Demo-BHIS) and super admin."""
    migrate()
    demo_dates()
    py = sys.executable
    scripts_dir = PROJECT_ROOT / "infra" / "scripts"
    r1 = subprocess.run([py, str(scripts_dir / "setup_test_users.py")], cwd=PROJECT_ROOT)
    r2 = subprocess.run([py, str(scripts_dir / "setup_super_admin.py")], cwd=PROJECT_ROOT)
    if r1.returncode != 0 or r2.returncode != 0:
        sys.exit(1)
    print("Setup done. See docs/TENANTS_AND_DEPLOYMENT.md for login credentials.")


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(0)
    cmd = sys.argv[1].lower()
    if cmd == "migrate":
        migrate()
    elif cmd == "setup":
        setup()
    elif cmd == "demo-dates":
        demo_dates()
    elif cmd == "reset":
        reset()
    elif cmd == "backup":
        backup()
    elif cmd == "restore":
        args = [a for a in sys.argv[2:] if a != "--yes"]
        restore(args[0] if args else None, yes="--yes" in sys.argv[2:])
    else:
        print("Commands: migrate | setup | demo-dates | reset | backup | restore <path>")
        sys.exit(1)

if __name__ == "__main__":
    main()
