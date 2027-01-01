# CampusCircle roadmap

One place for what is done, what is next and why. Status: R1 to R3 done, R4 next (2026-12-30). The app runs on the owner's Mac with the database in Supabase; it moves online when there is a need. Setup today and target: [ARCHITECTURE.md](ARCHITECTURE.md).

## Goal

One product that many schools use. Each school's people and events stay private, visitors can see what the product does, and schools can invite each other to competitions.

| Who | Can do |
|---|---|
| **Visitor** (no login) | Watch the tour videos, read Help, see the short public notice of *open* events |
| **Guest** (login, from another school) | Apply for open events, follow their own applications. Nothing else of the host school |
| **Member** (parent or student approved by the school) | See the school's events and files, register |
| **School admin / organizer** | Approve people and applications, run events |
| **Super admin** | Set up schools, support them |

## Two approvals, one screen for the admin

**1. Joining a school.** A person signs up with the school's join code, and waits. They see only "waiting for approval" until an admin accepts. The code picks the right school; the approval keeps strangers out even if the code leaks.

**2. Registering for an event.** Each event has an "approve each registration" switch: always on for guests, optional for members.

Both use the same steps: **Waiting → Approved / Declined / More information needed**. The admin sees:

- **Checked by the app:** age on the event date, grade, school, deadline, places left, places per school.
- **Checked by the admin offline:** a tick list such as "age proof seen", "school ID seen", "grade confirmed with school", with a note. Record that the check was made; do not store copies of ID documents.
- Who decided and when.

## Inter-school events

- An event is **School only** (default) or **Open to other schools**. Only the organizer can open it.
- The public notice of an open event shows title, date, place, who can apply and the deadline. Never participants, files or contact details of children.
- The organizer sets the rules: age range, grades, invited schools (or any), places in total and per school, deadline.
- A guest's application lives in the host school's data, but the guest never becomes a user there. Children of another school on CampusCircle come with that school's approval; others apply with a guest account.
- How it works: [INTER_SCHOOL_EVENTS.md](INTER_SCHOOL_EVENTS.md).
- Later: a teacher registers a whole team, results, certificates.

## Releases

| # | Release | What it gives | Status |
|---|---|---|---|
| R0 | **Safe base**: backup, login and token checks, private events, working event files, Android build and icon | Ready to build on | Done 2026-12-29 |
| R1 | **Show what it is**: public Tour page with videos, open Help, upcoming demo events, own icons on web and iPhone | Visitors understand the product without an account | Done |
| R2 | **Approval to join**: join codes, waiting screen, approval screen with offline checks, parental consent | Only checked people get in | Done 2026-12-30 |
| R3 | **Inter-school events**: open events, guests, eligibility rules, application approval. Built and shown with the two demo schools | Other schools can take part | Done 2026-12-30 |
| R4 | **Ready to move**: own development database, automatic backup, address settings, file storage | Moving becomes a small step; safer on the Mac too | Next |
| R5 | **New school in minutes**: create a school from the app, own address and logo, limits per school | The SaaS model | |
| R6 | **Notifications**: approved, declined, event changed, reminder (email first, then app) | People don't have to keep checking | |
| R7 | **Plans and stores**: plans and payment, Play Store and App Store | Sell it | |

Moving online is not a release of its own: it happens when one of the reasons under [Moving off the Mac](#moving-off-the-mac) comes up. R4 can be pulled forward at any time. R7 needs the app online.

### R1: videos

Short, no voice, with captions, recorded from the real screens with made-up names. Shown on the Tour page and in the matching Help section.

| Video | Length | Recorded in |
|---|---|---|
| What is CampusCircle? | 41 s | R1 |
| Parent: add a child, find an event, register | 40 s | R1, again after R2 |
| School admin: create an event, add files, see who registered | 49 s | R1, again after R3 |
| Joining your school and getting approved | 50 s | R2 |
| Taking part in another school's event | 58 s | R3 |

Demo events get dates relative to today, so the demo never looks empty. Recording is scripted, so a changed screen means running it again.

### R2: approval to join

How it works: [AUTH_AND_REGISTRATION.md](AUTH_AND_REGISTRATION.md).

- [x] Join code instead of guessing the school from the email address
- [x] New accounts wait; the backend refuses everything except their own application
- [x] Approval screen with offline checks, questions and history, including children added by a parent
- [x] A parent approves every student under 18
- [x] Existing accounts stay approved

Left for later: verified email addresses (R6, when the app can send email); joining the records when a child added by a parent turns 14 and signs up; a short privacy notice at sign-up. India's data protection rules (main duties expected from May 2027) are widely read as needing a parent's consent under 18: get proper legal advice before the first real school.

### R3: inter-school events

- [x] Rules for each event: age, grades, deadline, places for each school, invited schools
- [x] Public notice, guest accounts, applications, My applications
- [x] The organizer approves every guest, and members too if they want
- [x] Video and Help

Left for later: a teacher registers a whole team, results, certificates.

### R4: ready to move

Useful on the Mac already, and needed before any move.

- [x] Own database for development, so tests never touch live data ([how](DATABASE.md#development-database-sandbox))
- [x] Automatic daily backup with event files and a restore test ([how](DATABASE.md#backup-and-restore))
- [x] Encrypted second copy of each backup in a synced cloud folder
- [ ] Allowed web addresses from settings instead of fixed in the code
- [ ] Event files can live in private Supabase Storage (switch in settings)
- [x] Limit on login and sign-up attempts ([numbers](AUTH_AND_REGISTRATION.md#limits-on-tries))
- [ ] Delete the details of guests a fixed time after the event
- [ ] Demo accounts: own passwords, and the Help page no longer shows an admin login

### R5: schools (tenants)

Keep one database schema per school, as built. Data is separated and one school can be backed up or removed alone.

| School | Use |
|---|---|
| Demo-Circle | Demo; once online, reset every night |
| Demo-BHIS | Second demo that shows separation. If it stands for a real school, use a made-up name in public unless that school agrees |
| Real schools | Own schema, join code, address (`/s/<school>`), logo, limits |

- [ ] One script creates the schema, settings and first admin (today the setup is copied SQL)
- [ ] Database changes run for every school, tracked per school
- [ ] Limits per school: members, events, file space
- [ ] Export or delete a school's data on request

Plans (R7) can build on those limits: a free trial, a standard school plan and one with inter-school events and more file space. Prices are not decided.

## Moving off the Mac

Move one stage when its reason comes up, not before.

| Stage | Reason to go there | Setup | Cost |
|---|---|---|---|
| **0. Now** | Building, and demos at home | Docker Desktop on the Mac, Supabase free | Free |
| **1. Show it elsewhere** | Someone outside the home Wi-Fi should see a demo | Same Mac, with a temporary tunnel that is closed afterwards. New demo passwords first. Demo people only | Free |
| **2. First real school** | A school wants to try it with real families | Web app and backend online, Supabase paid, everything in R4 done | Supabase Pro from $25 a month; the rest small at this size |
| **3. Several schools** | A second paying school, or the first one feels slow | R5 and R6 done, monitoring, spending alert, more backend instances if needed | Grows with use |

Rules that hold at every stage:

- **No real families before stage 2.** Until then only demo people, because the Mac is not always on.
- **Nothing is reachable from outside** while the demo accounts still use the public password.
- Get legal advice on children's data before stage 2.

### Where to host at stage 2

| Option | Good | Not so good |
|---|---|---|
| **Cloud Run with Firebase Hosting (recommended)** | Same setup as photo-booth, can sit beside the database in Singapore, pays only for use | First call after a quiet time is slow |
| Render with Firebase Hosting | No Google Cloud setup, deploys from GitHub | The free one sleeps after about 15 minutes; staying awake is paid |
| Rented server | Fixed fee, always on | Updates, security and backups are our job |

Choose when stage 2 comes; prices and free plans will have changed by then. The container is the same for all three.

### Steps for stage 2

- [ ] R4 finished
- [ ] Hosting account with a spending alert and a limit on instances
- [ ] Backend in Singapore, secrets in the host's secret store
- [ ] Supabase Pro, so the database no longer pauses
- [ ] Web app and Android app built for the online address
- [ ] Demo data reset every night, apart from real schools
- [ ] Try the whole flow online with demo people, then invite the school

## Decisions

| Date | Decision |
|---|---|
| 2026-12-29 | Events and files are only for logged-in people of the school (owner) |
| 2026-12-29 | Visitors learn about the product from videos and Help (owner) |
| 2026-12-29 | A school admin approves people before they can register, with room for offline checks such as age, school and grade (owner) |
| 2026-12-29 | Events can be opened to students and parents of other schools (owner) |
| 2026-12-29 | New people need a join code **and** admin approval (owner) |
| 2026-12-29 | Visitors may see the short public notice of open events (owner) |
| 2026-12-29 | Every student under 18 needs a parent's approval (owner) |
| 2026-12-30 | The app stays on the Mac (Docker Desktop) with the database in Supabase, and moves online in stages when needed (owner) |
