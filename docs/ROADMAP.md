# CampusCircle roadmap

One place for what is done, what is next and why. Status: R1 in progress (2026-12-29).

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
- A guest's application lives in the host school's data, with the role `guest`. This fits today's design: one login can already belong to several schools, each with its own schema.
- Later: a teacher registers a whole team, results, certificates.

## Releases

| # | Release | What it gives | Status |
|---|---|---|---|
| R0 | **Safe base**: backup, login and token checks, private events, working event files, Android build and icon | Ready to build on | Done 2026-12-29 |
| R1 | **Show what it is**: public Tour page with videos, open Help, upcoming demo events, own icons on web and iPhone | Visitors understand the product without an account | In progress |
| R2 | **Approval to join**: join codes, waiting screen, approval screen with offline checks, parental consent | Only checked people get in | |
| R3 | **Online**: hosting, separate development database, file storage, daily backup, spending alert | Reachable away from home | |
| R4 | **Inter-school events**: open events, guests, eligibility rules, application approval | Other schools can take part | |
| R5 | **New school in minutes**: create a school from the app, own address and logo, limits per school | The SaaS model | |
| R6 | **Notifications**: approved, declined, event changed, reminder (email first, then app) | People don't have to keep checking | |
| R7 | **Plans and stores**: plans and payment, Play Store and App Store | Sell it | |

R2 comes before R3 because open sign-up must not be online. R3 comes before R4 because other schools need to reach it.

### R1: videos

Short, no voice, with captions, recorded from the real screens with made-up names. Shown on the Tour page and in the matching Help section.

| Video | Length | Recorded in |
|---|---|---|
| What is CampusCircle? | 60–90 s | R1 |
| Parent: add a child, find an event, register | 60 s | R1, again after R2 |
| School admin: create an event, add files, see who registered | 60–90 s | R1, again after R2 |
| Joining your school and getting approved | 45 s | R2 |
| Taking part in another school's event | 60 s | R4 |

Demo events get dates relative to today, so the demo never looks empty. Recording is scripted, so a changed screen means running it again.

### R2: approval to join

- Sign-up asks for the join code instead of guessing the school from the email address (today: "bhis" in the address).
- New accounts start as *waiting*. The backend refuses everything except their own status.
- The approval screen described above, including children added by a parent.
- Existing accounts are marked approved.
- **Consent:** today a student of 14 can sign up alone. India's data protection rules (main duties expected from May 2027) are widely read as needing a parent's consent under 18. Plan: a parent approves every student under 18. Get proper legal advice before the first real school.

### R3: hosting

| Option | Cost | Good | Not so good |
|---|---|---|---|
| **A. Firebase Hosting + Cloud Run + Supabase (recommended)** | Small use should fit the free allowances; Supabase Pro from $25 a month when real schools join | Same setup as photo-booth, container already exists, can sit next to the database in Singapore, which also makes it faster | First call after a quiet time is slow |
| B. Firebase Hosting + Render + Supabase | Free to try, paid to stay awake | No Google Cloud setup, deploys from GitHub | The free one sleeps after 15 minutes without use and is slow to wake |
| C. The Mac with a tunnel | Free | Nothing to move | Stops whenever the Mac sleeps; demos only |
| D. One rented server | Fixed monthly fee | Simple, always on | Updates, security and backups are our job |

Needed for A:

- [ ] Own Google Cloud project with a spending alert and a limit on instances
- [ ] Backend in Singapore (`asia-southeast1`), beside the database
- [ ] Event files in private Supabase Storage: a Cloud Run container loses its disk on restart
- [ ] Secrets in Secret Manager, production settings for allowed web addresses
- [ ] Separate database for development, so tests never touch live data
- [ ] Daily backup kept outside Supabase, with a restore test
- [ ] Limit on login and sign-up attempts
- [ ] Demo accounts: own passwords, no public admin account, demo data reset every night
- [ ] Android app built for the online address

The free Supabase plan pauses after a week without use. Fine for a demo; move to Pro before the first real school.

### R5: schools (tenants)

Keep one database schema per school, as built. Data is separated and one school can be backed up or removed alone.

| School | Use |
|---|---|
| Demo-Circle | Public demo, reset every night |
| Demo-BHIS | Second demo that shows separation. If it stands for a real school, use a made-up name in public unless that school agrees |
| Real schools | Own schema, join code, address (`/s/<school>`), logo, limits |

- [ ] One script creates the schema, settings and first admin (today the setup is copied SQL)
- [ ] Database changes run for every school, tracked per school
- [ ] Limits per school: members, events, file space
- [ ] Export or delete a school's data on request

Plans (R7) can build on those limits: a free trial, a standard school plan and one with inter-school events and more file space. Prices are not decided.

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

### Open

- **Hosting:** the owner asked for alternatives to Cloud Run. To settle before R3; R1 and R2 don't depend on it.
