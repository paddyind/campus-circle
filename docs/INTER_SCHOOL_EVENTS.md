# Inter-school events

A school can open one of its events to children from other schools. The rest of the school stays closed to them.

## Steps

1. **Open the event.** An organizer chooses "Our school and other schools" in the event form and sets the rules: age on the day, grades, deadline, places in total and for each other school, and optionally which schools are invited.
2. **Public notice.** Anyone can read it at `/open-events`: school, title, time, place, rules, deadline and an optional public text. Never the description, files, participants or number of registrations.
3. **Apply.** The app checks the rules and says why a child can't take part.

   | Who | How |
   |---|---|
   | Parent whose school uses CampusCircle | Logs in there and picks a child that school has approved |
   | Parent whose school doesn't | Makes a guest account and writes the child's details |
   | Student of 18 and older | Applies alone. Under 18, a parent has to |
   | Member of the host school | Registers on the event page, as always |

4. **Approval.** The organizer decides under Manage → Approvals → Taking part in events, with the same offline checks, questions and history as for [joining a school](AUTH_AND_REGISTRATION.md). The page says whether another school on CampusCircle has already approved the child.
5. **Approved guests** see the description and the files marked "Participants only", under My applications. They count as registered, and can withdraw until the "cancel by" time. Withdrawing deletes everything stored for the application.

The rules (age, grade, deadline) hold for the host school's own members too. The organizer can also choose to approve each of their registrations.

## Who can see what

- The child's name, date of birth, grade and school and the parent's contact details are **copied** into the host school's data when applying. The host school can't read anything else of the other school, and the parent sees what is sent before sending it.
- Applicants never become users of the host school. They reach it only through `/api/open-events`, which gives out the public notice and their own applications.
- A guest account belongs to no school. Every other route refuses it.

## In the code

| What | Where |
|---|---|
| Rules, without database access | `backend/app/core/event_rules.py` |
| Public notice, applying, own applications | `backend/app/api/open_events.py` |
| Registering as a member, the organizer's decisions | `backend/app/api/applications.py` |
| Screens | `frontend/src/features/interschool/`, `ApprovalsPage.js` and `EventRulesFields.js` in `features/admin/components/` |
| Event rules, `event_applications`, `public.guests` | `database/006_inter_school_events.sql` |
| Check of the whole flow on a throwaway copy | `infra/demo/stack.sh up && infra/demo/check_inter_school.py` |

A super admin can switch it off for a school under Tenant Settings ("Inter-school Events").

An approved member is in `event_registrations`. An approved guest is only in `event_applications` (`is_guest`), so every count of participants has to add both; `EVENT_SQL` in `backend/app/api/events.py` does.

## Not there yet

- Emails of guests are not verified and sign-up attempts are not limited (R4, R6).
- Nobody is told when something changes; people look at My applications (R6).
- The places per school for guest accounts go by the school name they typed. The organizer sees the name before approving.
- Details of guests stay after the event. Delete them after a fixed time before real schools use this (R4).
- Teachers registering a whole team, results, certificates.
