# Changelog

All notable changes to the CampusCircle project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Sandbox:** `sandbox.sh up` starts a complete development copy on http://localhost:3130 with its own database, sign-in service and files, apart from the live data. `db reset` now asks before deleting a database that is not local. See `docs/DATABASE.md`.
- **Daily backup:** the container `campus-circle-backup` saves the database and event files once a day, restores each backup into a throwaway database to prove it works, and keeps 14 days plus 6 months. Optional encrypted copy in a second place. `docker-manage.sh backup` shows the status, and `db restore` takes a backup folder. See `docs/DATABASE.md`.
- **Inter-school events:** an organizer can open an event to other schools and set who can take part (age, grade, deadline, places for each school, invited schools). Visitors see a short notice under Open events. Parents apply from their own school's account or with a guest account, and the organizer approves every guest under Manage → Approvals. The rules also hold for the school's own members, whose registrations can need approval too. See `docs/INTER_SCHOOL_EVENTS.md`. Needs `database/006_inter_school_events.sql`.
- **Tour:** a video about taking part in another school's event.
- **Approval to join:** people sign up with their school's join code and wait until an admin approves them under Manage → Approvals. The admin sees age, school and grade, ticks what was checked outside the app, and can ask a question. Every decision is kept with name and time. Students under 18 also need a parent's approval. Existing people stay approved. Needs `database/005_membership_approval.sql`.
- **Tour:** a video about joining a school.
- **Tour:** public page (`/tour`) with three short captioned videos: what CampusCircle is, for parents, for schools. Linked from the menu, home and Help. Filmed from the real screens with made-up people by `infra/demo/` (see its scripts), so they can be filmed again when screens change.
- **`db demo-dates`:** moves the demo events so they are upcoming again. `db setup` does it too.
- **Icons:** the web app, browser tab and iPhone app now use CampusCircle's own icon.
- **Session expiry:** Redirect to login when token is cleared (AuthRedirect); 401 from events/dashboard API dispatches logout; SessionNotifier “Log in again”; login page shows “Your session expired” when applicable.
- **Tenant by login:** Backend resolves tenant by email on login (e.g. `bhis_*` → demo-bhis); check and auto-link use that schema; `GET /tenants/current` prefers tenant by email when user has multiple; frontend always sets tenant from API for non–super-admins.
- **Default tenant:** When not logged in, `getTenantSlug()` always returns demo-circle; super admin always defaults to Demo-Circle on login/bootstrap; logout clears stored tenant; `REACT_APP_TENANT_SLUG` for tenant-specific deployments.
- **Tenant switch refresh:** Events cache cleared on setCurrentTenant; Home, Events, Manage Users/Schools/Events refetch when `currentTenant` changes so data updates without leaving the page.
- **Manage menu:** Click-to-open dropdown (no hover-only); overlay and link click close menu for easier “Manage Users” access.

- **Android icon and splash:** CampusCircle's own (open book in a circle, indigo to purple) instead of Capacitor's defaults, including a themed icon for Android 13+. Redraw with `frontend/scripts/make-icons.py`.

### Security
- **Login and sign-up limits:** after 5 wrong passwords a person waits 15 minutes. Guessing join codes, trying many emails and mass sign-ups are limited too. See `docs/AUTH_AND_REGISTRATION.md`. Needs `database/007_attempt_limits.sql`.
- **Accounts:** signing up with an email that already has an account needs that account's password. Before, anyone could link someone else's account to a school. Students can no longer attach themselves to any parent by id.
- **Events:** events, schools and event files need a login, and only people of that school (or a super admin) can see them. Before, anyone could read either school's events. The home page asks visitors to log in.
- **Roles:** an account's own sign-up data can no longer make it an admin; on first login it can only become a parent or student.
- **Super admin password:** `setup_super_admin` has no default password any more, needs at least 12 characters, updates an existing account and no longer prints the password.
- **Login tokens:** the backend accepts a token only when Supabase confirms it. Before, a token Supabase rejected (or couldn't check) was read without verification, so anyone could pose as any user. Now a bad token gets 401 and an unreachable Supabase gets 503, both readable by the browser (CORS headers included).

### Fixed
- **Event page:** a refused registration shows the reason next to the event instead of replacing the whole page.
- **Full events:** the server now refuses registrations when all places are taken, also when several people press at once.
- **Student sign-up** asks for the date of birth. Before, it saved 1 January of a guessed year.
- **BHIS login** no longer depends on "bhis" being in the email address.
- **Profile:** changing a child's details works; the old Edit and Remove buttons did nothing.
- **Creating an event with a "cancel by" time** showed an error although the event was saved.
- **Event form:** the text box lost focus after every letter, and saving an edited event shifted its times by the time zone difference.
- **Event page:** the number of registrations updates right after registering, and reads "8 of 100 places taken".
- **Phone:** the calendar fits the screen. New pages open at the top.
- **Speed:** the backend reuses database connections instead of opening one per query. Opening an event page directly could take so long that the app logged you out.
- **Event files:** upload, list and download now use the person's role in the school. Before, admins could not upload, and files for participants could not be opened by anyone. "Public" is now labelled "Everyone at school".
- Footer "Events" link opened an invalid event page.
- **Backup and restore:** `db backup` now saves all tenants, the tenant registry and sign-in accounts (before: Demo-Circle only) and no longer needs `pg_dump` installed. `db restore` asks first and is all or nothing. Backup files are ignored by git.
- **`db reset`** dropped the schemas but never re-created them; it now runs the migrations.
- **Login error:** when Supabase is paused or unreachable, login says so (503) instead of "Login failed: Name or service not known". The "ensure backend is running" hint shows only when the browser can't reach the backend.
- **Android build in CI:** removed the `tools` SDK package, which Google no longer publishes.
- AuthRedirect: removed unused `React` import (ESLint).
- Backend login auto-link: indentation of try/except block under `if not user_check` (IndentationError on container start).

### Changed
- **Database layout**: Schema/seed SQL moved from `database/migrations/` to `database/`; migrations are optional when no migration data. Backups and initial/demo data use `database/backup/`. Scripts and docs updated.
- **Docs**: Children-under-14 design merged into `docs/DATABASE.md`; standalone `CHILDREN_UNDER_14_DESIGN.md` removed.
- **Docker**: Single `Dockerfile.frontend` (multi-stage: dev + prod); migrations service uses `postgres:15-alpine` image. Removed `Dockerfile.frontend.dev` and `Dockerfile.migrations`.

### Added
- **Tenant productization (Phase 1):** Default tenant "Demo-Circle" with tenant registry (`public.tenants`); migration `003_tenant_registry.sql`. Documentation: [TENANTS_AND_DEPLOYMENT.md](docs/TENANTS_AND_DEPLOYMENT.md) (tenants + deployment). ARCHITECTURE and README updated. CI and test data unchanged.
- Admin: Contact Submissions management with status tracking
- Admin: View registered members for events with pagination (RegistrationsModal on event detail and Manage Events)
- API: Endpoint for paginated event registrations (`GET /api/events/{id}/registrations`)
- Pre-deployment sanity test script (`scripts/sanity-test.sh`); runs in CI before build
- Script to fix duplicate/seed data (`scripts/fix_db_data.py`) for one-off DB cleanup
- API: Endpoint for contact form submissions (`POST /api/users/contact`)
- Database: `contact_submissions` table for handling user feedback
- Isolated authentication schema (`campus_circle_auth`) for complete portability
- Database backup and restore scripts (`backup-db.sh`, `restore-db.sh`)
- Comprehensive database schema with `campus_circle` namespace
- Docker Compose orchestration for all services
- FastAPI backend with Supabase integration
- React frontend with Redux state management
- Tailwind CSS for responsive design
- JWT-based authentication via Supabase
- Event management system
- Parent and student dashboards
- User registration and login flows
- Admin dashboard with user and event management
- Contact form for feedback, complaints, and suggestions
- Help page with FAQ and test credentials (configurable)
- Parent-child management: Parents can add children under 14 without creating login accounts
- Child email management: Children use parent's email by default, can be updated later
- API endpoint to update child information (`PUT /api/users/me/children/{child_id}`)
- Long-term solution for children under 14: No auth accounts required, email defaults to parent's email
- Migration `009_update_students_for_children_under_14.sql` for new child data model
- Documentation: `CHILDREN_UNDER_14_DESIGN.md` for architectural decisions
- Consolidated migrations: schema and seed in `database/` (001_schema.sql, 002_seed.sql)
- Single database script `infra/scripts/db.py`: migrate, reset, backup, restore (uses .env; run Supabase updates without SQL editor)
- Project layout: frontend, backend, database, docs, infra (Docker + scripts); helm and multi-DB support can extend infra

### Changed
- Renamed seed events to have "Demo_" prefix for clarity
- Consolidated documentation into README, ARCHITECTURE, and DATABASE
- Database: all schema and seed in `database/` (001_schema.sql, 002_seed.sql)
- Scripts: under `infra/scripts/` (db.py, docker-manage, setup-test-users, sanity-test)
- Optimized Docker setup for development and production
- Improved database schema isolation for portability
- Enhanced error handling in migrations
- Students table: `id` is now independent (not FK to auth.users), added `email` and `auth_user_id` fields
- Children under 14: No longer require auth accounts, use parent's email by default
- Event registration: Parents can register their children for events
- Admin users: Cannot register for events, dedicated admin dashboard
- Navigation: Role-based navigation menus (admin, parent, student)

### Fixed
- Event registration visibility: admins and event owners can view paginated registrations per event
- Duplicate event/seed data cleanup via fix_db_data.py
- Migration constraint conflicts (idempotent migrations)
- Database schema references to use isolated auth schema
- Docker Compose service dependencies
- Email confirmation issues: Added `ENABLE_EMAIL_CONFIRMATION` flag for development
- Admin role assignment: Fixed admin user role persistence
- Parent role assignment: Fixed parent user role persistence
- Event registration: Added unique constraint to prevent duplicate registrations
- Profile loading: Auto-create profiles for admin and parent users if missing
- Dashboard routing: Correct routing for admin users to `/dashboard/admin`
- User management: Fixed email display in admin user management
- Child creation: Removed unnecessary auth account creation for children under 14
- UUID type handling: Fixed UUID to string conversion in child creation

## [1.0.0] - 2024-01-XX

### Added
- Initial release
- Core event management functionality
- User authentication and authorization
- Parent and student user types
- School and class management
- Event registration system
- Database migrations
- Docker containerization
- API documentation

---

## Version History

- **1.0.0**: Initial production release with core features
