# Database Schema Documentation

## Overview

CampusCircle uses PostgreSQL as its primary database. The database can be hosted on Supabase (cloud) or run locally via Docker. The application uses isolated schemas for complete portability.

## Schema Structure

**Only two schemas are used:** `campus_circle` and `campus_circle_auth`. Any legacy schema named `campus-circle` (with hyphen) is dropped when you run migrations or reset.

### `campus_circle` Schema

All application tables are organized under the `campus_circle` schema to keep them separate from other projects and Supabase's default schemas.

**Domain**: campuscircle.com

### `campus_circle_auth` Schema

Isolated authentication schema for Campus Circle. This allows the application to be completely portable and recreatable independently.

**Note**: When using Supabase, sign-in uses Supabase's `auth.users` table. The app keeps a mirror in `campus_circle_auth.users` (synced in application code on registration and by `setup-test-users.sh` for demo users). There is no DB trigger; see [Auth and Registration](AUTH_AND_REGISTRATION.md).

## Database Setup

### Local Development (Docker)

The application includes a PostgreSQL container that runs automatically when using Docker Compose. The database is configured via environment variables in `.env`.

### Supabase (Production)

For production, use Supabase's managed PostgreSQL database. Configure the connection via environment variables.

## Schema Overview

### Core Tables

#### User Management

- **`campus_circle.users`** - User accounts linked to authentication
- **`campus_circle.user_roles`** - User role definitions (admin, event_owner, event_organizer, parent, student)
- **`campus_circle.parents`** - Parent user profiles
- **`campus_circle.students`** - Student user profiles
  - **Important**: Students can exist without auth accounts (children under 14)
  - **`id`**: UUID primary key (independent, not FK to auth.users)
  - **`email`**: Student email (defaults to parent's email, can be updated)
  - **`auth_user_id`**: Nullable FK to auth.users (set when student creates account at 14+)
- **`campus_circle.parent_students`** - Parent-student relationships
  - **Note**: Children under 14 can be added by parents without creating separate login accounts. These children are stored in `campus_circle.students` with `auth_user_id = NULL`. When they turn 14+, they can create their own account using their email, and `auth_user_id` will be set.

#### School Management

- **`campus_circle.schools`** - School information
- **`campus_circle.classes`** - Class/grade information

#### Event Management

- **`campus_circle.events`** - Event information
- **`campus_circle.event_registrations`** - Student event registrations
- **`campus_circle.event_updates`** - Event updates/announcements
- **`campus_circle.event_faqs`** - Event FAQs
- **`campus_circle.event_questions`** - Parent questions about events
- **`campus_circle.event_resources`** - Event resources (generic files: documents, media, agreements). Tenant/event-scoped. Categories: details, media, agreements. Visibility: public (everyone at the school), participants (registered for the event), private (organizers). Events and files always need a login.

#### Contact & Support

- **`campus_circle.contact_submissions`** - User contact submissions (feedback, complaints, suggestions)

#### Other Tables

- **`campus_circle.documents`** - Student documents
- **`campus_circle.audit_logs`** - Audit trail

### Authentication Schema

#### `campus_circle_auth.users`

Mirror of auth users for portability. When using **Supabase**, users are created in `auth.users`; the **backend** syncs them into `campus_circle_auth.users` on registration (parent/student), and `./infra/scripts/run.sh setup_test_users` syncs demo users. There is no database trigger—sync is application-driven. See [AUTH_AND_REGISTRATION.md](AUTH_AND_REGISTRATION.md). If `campus_circle_auth.users` is empty, run migrations, then `./infra/scripts/run.sh setup_test_users` (with `.env` pointing at your Supabase DB).

| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key (matches auth.users id when using Supabase) |
| email | TEXT | User email (unique) |
| encrypted_password | TEXT | Hashed password |
| email_confirmed_at | TIMESTAMPTZ | Email confirmation timestamp |
| created_at | TIMESTAMPTZ | Account creation timestamp |
| updated_at | TIMESTAMPTZ | Last update timestamp |

## Database Setup and Migrations

Schema and seed data live in the **`database/`** directory. The structure is in place even when there is no migration data; when present, SQL files are applied in order. Use the same credentials as the app (`.env`) so you can update Supabase or local Postgres without opening the SQL editor.

### SQL files (when present)

1. **`001_schema.sql`** – Full schema (auth, users, schools, events, contact_submissions, etc.). The `students` table includes children-under-14 design: independent `id`, optional `email`, nullable `auth_user_id`.
2. **`002_seed.sql`** – Sample data (user_roles, schools, classes, Demo_ events). Users are created via `setup-test-users.sh`.
3. **`003`**, **`004`**, **`005`** – Tenants, event files, and approval to join (see TENANTS_AND_DEPLOYMENT.md).

### Running Migrations (using .env)

**Supabase or any Postgres** (recommended – no SQL editor needed):

```bash
# Apply or update schema and seed (idempotent)
./infra/scripts/run.sh db migrate
```

**Fresh database** (drop and recreate schemas, then apply 001 and 002):

```bash
./infra/scripts/run.sh db reset
```

**Docker** (local DB only):

```bash
./infra/scripts/docker-manage.sh migrate
```

Requires: `psycopg2-binary` and a `.env` with `SUPABASE_DB_HOST`, `SUPABASE_DB_PORT`, `SUPABASE_DB_NAME`, `SUPABASE_DB_USER`, `SUPABASE_DB_PASSWORD`. Optional: `SUPABASE_DB_SSLMODE=require` for Supabase.

**Supabase when deployed:** The app uses only these env vars (no infra logic in code). If you see "Network is unreachable" to the DB, use Supabase's connection pooler: in Dashboard → Database → **Connect** → Connection pooling, choose **Transaction** (port 6543, same host) or **Session** (pooler host + port 5432, user `postgres.<project-ref>`). Set `SUPABASE_DB_SSLMODE=require`. See `.env.example` for details.

## Authentication

The application uses Supabase Auth for authentication. **Real users** who register go into Supabase's `auth.users`; the backend adds them to the school's `campus_circle_auth.users`, `campus_circle.users` (waiting for approval) and profile table. There is no migrate-step sync; see **[AUTH_AND_REGISTRATION.md](AUTH_AND_REGISTRATION.md)** for the full flow and how to restrict sign-ups by email domain (e.g. to keep users tenant- or application-specific).

### Children Under 14 (Long-term Solution)

**Important Design Decision**: Children under 14 do not require auth accounts. This eliminates unique-email generation and auth-account creation for children.

**Design principles**:
1. **No Auth Accounts for Children Under 14**: Children don't need login accounts, so we don't create them.
2. **Parent Email by Default**: Children use their parent's email by default, which can be updated later.
3. **Future Account Creation**: When children turn 14+, they can create their own account using their email.
4. **No Email Conflicts**: Use parent's email or a custom email set by the parent.

**Data model**:
- `campus_circle.students.id` is independent (not a FK to `auth.users`)
- `campus_circle.students.email` stores the child's email (defaults to parent's email)
- `campus_circle.students.auth_user_id` is NULL for children under 14; set when the child creates an account at 14+

**API**:
- **POST /api/users/me/children**: Creates student record directly (no auth account). Body: `full_name`, `dob`, optional `email` (defaults to parent's email), `school_id`, `class_id`. The school approves each child: see [AUTH_AND_REGISTRATION.md](AUTH_AND_REGISTRATION.md).
- **PUT /api/users/me/children/{child_id}**: Parents can update child info, including email.
- **GET /api/users/me/children**: Returns children with `email` and `auth_user_id`.

**Workflow**: Parent adds child (name, optional email, DOB under 14) → student row created with `auth_user_id = NULL`. Parent can update child email later. From 14 the student signs up themselves. That makes a new student row; joining the two is not built yet.

**Schema**: The `students` table in `001_schema.sql` defines this. Related: `backend/app/api/users.py`, `backend/app/schemas.py` (ChildCreate, ChildUpdate), frontend `AddChildModal.js`, `ChildSelectionModal.js`.

## Test Users

Test users should be created through the application's registration API or Supabase Dashboard.

To create test users:

1. Sign up in the app with a join code, then approve under Manage → Approvals.

2. Or create them manually in Supabase Dashboard:
   - Go to Authentication → Users
   - Create a new user
   - Then insert corresponding records in `campus_circle.users` and profile tables

## Development database (sandbox)

A second, complete copy of CampusCircle for building and testing. It has its own Postgres, the same sign-in service Supabase runs, its own event files and made-up people. It never uses the connection details in `.env`, so it can't reach the live data.

```bash
./infra/scripts/sandbox.sh up          # http://localhost:3130, a yellow "Sandbox" label marks it
./infra/scripts/sandbox.sh stop        # its data stays
./infra/scripts/sandbox.sh fresh       # throw its data away and start over
./infra/scripts/sandbox.sh db migrate  # any db.py command, on the sandbox
```

| | Live | Sandbox |
|---|---|---|
| Web app | http://localhost:3100 | http://localhost:3130 |
| Backend | http://localhost:3101 | http://localhost:3131 (reloads when code changes) |
| Database | Supabase, from `.env` | Local, port 3133 |
| Super admin | `SUPER_ADMIN_PASSWORD` in `.env` | `superadmin@campuscircle.com` / `sandbox-password` |
| Reachable from | Home Wi-Fi | This computer only |

**Changing the database:** write the new `.sql` file, add it to the list in `infra/scripts/db.py`, run it on the sandbox and test there. Then make a backup and run it on the live database with `run.sh db migrate`.

Both copies run the code in this folder. The live web app picks up a saved file at once; the live backend does so after a restart.

## Backup and Restore

A backup is made every day by the container `campus-circle-backup`. It starts with `docker-manage.sh dev`, `run` or `prod`, and again by itself when Docker Desktop starts. It works by date, so a Mac that was asleep catches up when it wakes. A failed backup is tried again every half hour.

```bash
./infra/scripts/docker-manage.sh backup              # last good backup, what is in it, last error
./infra/scripts/docker-manage.sh backup now          # make one now, for example before a database change
./infra/scripts/docker-manage.sh backup test 2026-12-30_230448   # check an older one again

# Put one back (asks you to type "restore" first; --yes skips the question)
./infra/scripts/run.sh db restore <backup folder>/2026-12-30_230448
```

| Question | Answer |
|---|---|
| **What is saved** | Every school (`campus_*` schemas), the shared tables (`public`), the Supabase sign-in accounts (`auth`) and the uploaded event files. The library app shares the same database, so its `public` tables are included |
| **How it is checked** | Each backup is restored into a throwaway database inside the container, and the event files are compared with the list in the database. A backup that can't be restored is not kept |
| **How I know it works** | Docker Desktop shows the container as unhealthy when there was no good backup for 36 hours. `docker-manage.sh backup` shows the reason |
| **How long they are kept** | 14 days, and the first of each month for 6 months. Backups made by hand (`backup_*.dump`) are never deleted |
| **Where** | `CAMPUS_BACKUP_DIR` in `.env`, or `database/backup/` |

**Second place.** Without one, a broken or lost Mac takes the backups with it. Set `CAMPUS_BACKUP_COPY_DIR` (another disk, or a folder that syncs to a cloud) and `CAMPUS_BACKUP_PASSPHRASE` in `.env`, then run `docker-manage.sh start backup`. Copies there are encrypted. Keep the passphrase in a password manager too: without it nobody can open them. To use a copy, run `docker-manage.sh backup unlock <file name>`, which puts the folder back with the other backups.

Good to know:

- **What is restored:** the `campus_*` and `public` data, replacing what is there. The database part is all or nothing: if a step fails, it stays as it was. Event files are added back; files uploaded since then stay.
- **Sign-in accounts** are in the backup but are **not** put back, because Supabase manages that schema. If the accounts themselves are lost (for example in a new Supabase project), they have to be recovered from the file by hand first, as the app's users refer to them.
- **Not restored:** custom database permissions (grants). Row-level security rules are restored.
- **Keep backups private.** They hold personal data and password hashes, and this repository is public. Git ignores them.
- **Free Supabase projects pause when idle.** If backup or login can't reach the database, resume the project in the Supabase dashboard.
- `run.sh db backup` still writes a single `.dump` file of the database, without event files. `restore` also takes such a file, or a plain `.sql` file, which is run as is.

## Indexes

Key indexes for performance:

- `campus_circle.users.role` - Index for role-based queries
- `campus_circle.events.start_time` - Index for date-based queries
- `campus_circle.events.is_published` - Partial index for published events
- `campus_circle.event_registrations(event_id, student_id)` - Composite index for registration lookups
- `campus_circle_auth.users.email` - Unique index for email lookups

## Security Considerations

1. **Password Hashing**: All passwords are hashed using bcrypt
2. **JWT Tokens**: Authentication uses secure JWT tokens
3. **Row-Level Security**: Supabase RLS policies protect data access (when using Supabase)
4. **Connection Security**: Use SSL/TLS for database connections in production
5. **Schema Isolation**: Separate schemas prevent cross-application data access

## Environment Variables

Required database configuration:

```env
SUPABASE_DB_HOST=db
SUPABASE_DB_PORT=5432
SUPABASE_DB_NAME=postgres
SUPABASE_DB_USER=postgres
SUPABASE_DB_PASSWORD=your_password
```

## Troubleshooting

### Connection Issues

1. Verify environment variables are set correctly
2. Check Docker container is running: `docker ps`
3. Verify network connectivity: `docker network ls`

### Migration Errors

1. Check migration order is correct
2. Verify database user has CREATE/ALTER permissions
3. Review migration logs for specific errors
4. Ensure schemas don't already exist if running migrations multiple times

### Schema Issues

1. Verify schemas exist: `\dn campus_circle*`
2. Check table structure: `\dt campus_circle.*`
3. Verify foreign key constraints: `\d+ campus_circle.users`

## Notes

- All timestamps use `TIMESTAMPTZ` (timestamp with timezone)
- UUIDs are used for all primary keys
- Foreign key constraints ensure referential integrity
- Indexes are created for frequently queried columns
- The `campus_circle` schema keeps the application data isolated from other projects
- The `campus_circle_auth` schema provides isolated authentication for portability
- Use `./infra/scripts/run.sh db migrate` to apply migrations to Supabase or local Postgres without opening the SQL editor