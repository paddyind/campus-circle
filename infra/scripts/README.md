# Infra Scripts

Run all commands from **project root**. Python scripts should be run via **`./infra/scripts/run.sh`** so the project's `.venv` and `backend/requirements.txt` are used (no need for system Python to have the right libraries).

## One-time setup (recommended)

After cloning and configuring `.env`:

```bash
./infra/scripts/run.sh db setup
```

This runs **migrate** (001→007) then **demo users** (Demo-Circle + Demo-BHIS) and **super admin**. One command for a full demo-ready DB.

## Runner script (use this for Python)

| Invocation | What it runs |
|------------|----------------|
| `./infra/scripts/run.sh db setup` | `db.py setup` (migrate + users + super admin) |
| `./infra/scripts/run.sh db migrate` | `db.py migrate` |
| `./infra/scripts/run.sh db demo-dates` | `db.py demo-dates` (demo events become upcoming again; other events untouched) |
| `./infra/scripts/run.sh db reset` | `db.py reset` |
| `./infra/scripts/run.sh db backup` | `db.py backup` (one `.dump` by hand, without event files; needs Docker) |
| `./infra/scripts/run.sh db restore <path>` | `db.py restore` (a daily backup folder or a `.dump`; asks first) |
| `./infra/scripts/run.sh setup_super_admin` | `setup_super_admin.py` |
| `./infra/scripts/run.sh setup_tenant_users demo-bhis` | `setup_tenant_users.py demo-bhis` |
| `./infra/scripts/run.sh infra/scripts/db.py setup` | Any script by path |

`run.sh` creates `.venv` and installs `backend/requirements.txt` if needed, then runs the script with that interpreter.

## Scripts at a glance

| What you need | Command | Notes |
|---------------|---------|--------|
| **Full DB + users (first time)** | `./infra/scripts/run.sh db setup` | Migrate + demo users + super admin |
| **Schema only** | `./infra/scripts/run.sh db migrate` | 001–004 in order |
| **Development copy** | `./infra/scripts/sandbox.sh up` | Own database and demo people on http://localhost:3130. Also `stop`, `fresh`, `db <command>` |
| **Fresh DB (drop & re-run)** | `./infra/scripts/run.sh db reset` | Deletes every school's data, then migrate. Asks first unless the database is local |
| **Backup** | `./infra/scripts/docker-manage.sh backup` | Runs daily by itself. Shows status; also `now`, `test <name>`, `unlock <file>` |
| **Restore** | `./infra/scripts/run.sh db restore <path>` | Asks first |
| **Demo users (both tenants)** | `./infra/scripts/setup-test-users.sh` | Or `./infra/scripts/run.sh setup_test_users` |
| **One tenant’s users** | `./infra/scripts/run.sh setup_tenant_users demo-bhis` | After 004 for that tenant |
| **Super admin only** | `./infra/scripts/run.sh setup_super_admin` | After 003; env: `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` |
| **Verify before push (CI-like)** | `./infra/scripts/ci-verify.sh` | Sanity tests + docker compose config. Add `--build` to also build images. |
| **Docker run (demo/MVP)** | `./infra/scripts/docker-manage.sh run` | Stop all, then build + start backend + frontend dev. http://localhost:3100. |
| **Docker dev** | `./infra/scripts/docker-manage.sh dev` | Build + recreate backend + frontend (http://localhost:3100). |
| **Docker prod** | `./infra/scripts/docker-manage.sh prod` | Backend + Nginx (needs existing `frontend/build`). |
| **Docker deploy** | `./infra/scripts/docker-manage.sh deploy` | Stop all, build frontend + backend, start prod stack. |
| **Docker migrate** | `./infra/scripts/docker-manage.sh migrate` | Runs migrations in Docker. |
| **Android (Capacitor)** | `./infra/scripts/docker-manage.sh android` | Build web, sync, open Android Studio. Use `REACT_APP_API_URL` for device. |
| **APK (same-WiFi)** | `./infra/scripts/docker-manage.sh apk` | Build debug APK; auto-detects LAN IP for device testing. |
| **iOS (Capacitor)** | `./infra/scripts/docker-manage.sh ios` | Build web, sync, open Xcode. Use `REACT_APP_API_URL` for device. |
| **Fix cross-tenant users** | `./infra/scripts/run.sh fix_tenant_users` | Remove demo_* from campus_bhis, bhis_* from campus_circle. |
| **Pre-deploy check** | `./infra/scripts/sanity-test.sh` | Used in CI |

## Tour videos (infra/demo/)

The videos on `/tour` are filmed by a script, against a private throwaway backend with made-up people. After changing a screen, film again: the steps are at the top of `infra/demo/record.mjs`.

## SQL migrations (database/)

| File | Purpose |
|------|--------|
| 001_schema.sql | Demo-Circle app + auth schemas |
| 002_seed.sql | Demo-Circle seed (schools, events, roles) |
| 003_tenants_multitenancy.sql | `public.tenants`, `public.super_admins`, Demo-BHIS schema + seed |
| 004_event_resources_and_features.sql | `event_resources` table (both schemas), tenant feature flags |
| 005_membership_approval.sql | Join codes, approval status, parent consent, approval history |
| 006_inter_school_events.sql | Event rules, applications from other schools, guest accounts (`public.guests`) |
| 007_attempt_limits.sql | Limits on tries to log in and sign up (`public.attempts`) |

Order is fixed in `db.py`; do not skip or reorder.

## Paths and env

- **.env**: Project root. Required for DB and user-setup scripts.
- **Backups**: `CAMPUS_BACKUP_DIR` in `.env`, or `database/backup/`. See [DATABASE.md](../../docs/DATABASE.md#backup-and-restore).

See [TENANTS_AND_DEPLOYMENT.md](../../docs/TENANTS_AND_DEPLOYMENT.md) for tenants, super admin, and deployment.
