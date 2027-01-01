# Architecture

How CampusCircle runs today, and where it can go when there is a need. The app stays on the owner's Mac for now, with the database in Supabase (decided 2026-12-30). When to move, and the steps, are in [ROADMAP.md](ROADMAP.md#moving-off-the-mac).

## Today

```mermaid
flowchart LR
  browser["Browser on the Mac"]
  phone["Android or iPhone app<br/>same Wi-Fi only"]
  subgraph mac["Mac, Docker Desktop"]
    web["Web app<br/>React, port 3100"]
    api["Backend<br/>FastAPI, port 3101"]
    files[("Event files<br/>Docker volume")]
    backup["Daily backup<br/>tested after each run"]
  end
  subgraph supabase["Supabase, Singapore, free plan"]
    auth["Sign-in accounts"]
    db[("Postgres<br/>one schema per school")]
  end
  browser --> web
  browser --> api
  phone --> api
  api --> auth
  api --> db
  api --> files
  db -.-> backup
  files -.-> backup
```

| Part | What it is |
|---|---|
| **Web app** | React 18, Redux Toolkit, Tailwind. Development server in container `campus-circle-frontend-dev` |
| **Phone apps** | The same web app packed with Capacitor. The Mac's Wi-Fi address is built into the app |
| **Backend** | FastAPI in container `campus-circle-backend`. The only part that talks to the database. Plain SQL through psycopg2 |
| **Sign-in** | Supabase Auth. The backend asks Supabase about every login token |
| **Database** | Supabase Postgres. Schemas `campus_circle` and `campus_bhis` (plus `_auth`), and shared tables `public.tenants`, `public.super_admins` and `public.guests` |
| **Event files** | Docker volume `campus_circle_storage`, in folders by school and event |
| **Backup** | Container `campus-circle-backup`: database and event files once a day, each backup test-restored, with an encrypted copy in a synced cloud folder. See [DATABASE.md](DATABASE.md#backup-and-restore) |
| **Secrets** | `.env` on the Mac, never in git |
| **Checks** | GitHub Actions builds and tests every push. Nothing is deployed from there |

### What happens on each request

1. Supabase confirms the login token.
2. The backend picks the school from the `X-Tenant` header, only if the person belongs to it. Otherwise it uses the person's own school.
3. If the school hasn't approved the person, everything except their own application is refused.
4. The route checks the role, then reads and writes only that school's schema.

One exception: `/api/open-events` works across schools, for [inter-school events](INTER_SCHOOL_EVENTS.md). It gives out only public notices and a person's own applications.

More: [AUTH_AND_REGISTRATION.md](AUTH_AND_REGISTRATION.md), [TENANTS_AND_DEPLOYMENT.md](TENANTS_AND_DEPLOYMENT.md), [DATABASE.md](DATABASE.md).

### Limits of this setup

| Limit | Effect |
|---|---|
| Runs only while the Mac is awake, on the home Wi-Fi | Good for building and demos, not for a real school |
| Free Supabase pauses after a week without use | Restore it in the Supabase dashboard |
| Live app and development share one folder of code | Saved web code shows up in the live app at once, even though the data is separate ([sandbox](DATABASE.md#development-database-sandbox)) |
| Backups run only while the Mac and Docker are on | A day without the Mac is a day without a backup |
| The Mac talks to a database in Singapore | Most screens take 1 to 2 seconds |
| No HTTPS between phone and Mac | Home Wi-Fi only |

## Target

For when real schools use it. The parts stay the same; only the place they run changes.

```mermaid
flowchart LR
  people["Browsers and phone apps, anywhere"]
  subgraph online["Online"]
    web["Web app<br/>static hosting"]
    api["Backend<br/>same container, Singapore"]
    secrets["Secret store"]
  end
  subgraph supabase["Supabase, Singapore, paid plan"]
    auth["Sign-in accounts"]
    db[("Postgres<br/>one schema per school")]
    files[("Private event files")]
  end
  backup[("Daily backup<br/>kept elsewhere")]
  dev["Mac, Docker Desktop<br/>building and testing<br/>own database"]
  people --> web
  people --> api
  api --> auth
  api --> db
  api --> files
  api --> secrets
  db -.-> backup
  files -.-> backup
  dev -.->|"release"| online
```

| Part | Today | Target | What has to change |
|---|---|---|---|
| Web app | Development server on the Mac | Static hosting, for example Firebase Hosting | Build with the online address |
| Backend | Docker on the Mac | The same container on Cloud Run, Render or a rented server | Allowed web addresses are fixed to localhost in `main.py`; read them from settings |
| Database and sign-in | Supabase free | Supabase paid | Nothing in the code |
| Event files | Docker volume | Private Supabase Storage | `backend/app/core/storage.py`, and the download route in `api/events.py` |
| Secrets | `.env` | Secret store of the host | Nothing in the code: both arrive as environment variables |
| Development | Own database on the Mac (sandbox) | The same | Nothing |
| Backup | Daily on the Mac, with event files | The same, kept with another provider than the database | Run the same container next to the backend, and read event files from their new place |
| Phone apps | Home Wi-Fi address | Online address with HTTPS | New build |

## Keeping the move easy

New work follows these rules, so moving stays a matter of settings:

- Addresses, keys and paths come from environment variables.
- The backend keeps nothing in memory or on disk that matters after a restart. Event files are the one exception and are saved only through `core/storage.py`.
- Phone and web app talk only to the backend, never directly to Supabase.
- Database changes are numbered files in `database/`, safe to run again, and cover every school.
- No service of a single cloud provider in the app code, except Supabase for sign-in.
