# Joining a school

Supabase holds the sign-in accounts. Each school (tenant) keeps its own list of members and decides who gets in.

## Steps

1. **Join code.** An admin makes one under Manage → Approvals. No code means sign-up is closed. A new code stops the old one.
2. **Sign-up** with the code, at `/register/parent` or `/register/student` (`?code=` fills it in). Only the roles parent and student can be chosen; an admin makes other people staff. If the email already has an account, its password is needed.
3. **Waiting.** The person can log in, but sees only their own application. Parents can add children under 14 now.
4. **Approval.** The admin sees age, school, grade, contact and the parent's answer, ticks what was checked outside the app, and approves, declines or asks a question. Never store copies of documents.

| Person | Extra rule before approval |
|---|---|
| Child under 14 | Added by a parent, who must be approved first. No own login |
| Student 14 to 17 | Names a parent's email. That parent agrees in their own account and must be approved too |
| Student 18 and older, parent | None |

Emails are not verified, so a student could sign up a pretend parent. The admin's check of the parent is what stops that.

After approval, changing a child's name, date of birth, school or grade sends the child back to waiting. A student's date of birth can change only after the admin presses "Ask for more".

## Limits on tries

| What | Limit |
|---|---|
| Wrong passwords for one email from one network address | 5 in 15 minutes. The right password clears them |
| Wrong passwords for one email from anywhere | 30 in an hour |
| Wrong passwords from one address, any email | 50 in 15 minutes |
| Wrong join codes from one address | 50 in 15 minutes |
| Sign-ups from one address | 200 in an hour with a join code, 30 for guests |

After that the app says how many minutes to wait. Signing up with an email that already has an account checks that account's password, so it counts as a login. The numbers are at the top of `backend/app/core/attempts.py`.

- **Everyone counts as one address on Docker Desktop**, because it hides the real one. It doesn't matter for a few people at home.
- **Behind a proxy** (nginx, or a host's load balancer) set `TRUSTED_PROXIES` in `.env` to the number of proxies, and let nobody reach the backend around them. Otherwise all visitors share one limit, or can fake their address.
- **To let someone in sooner:** `DELETE FROM public.attempts;` in the Supabase SQL editor.

## In the code

| What | Where |
|---|---|
| Every route is closed to people who aren't approved, except the short list in `may_use()` | `backend/app/auth/tenant_middleware.py`, `backend/app/core/membership.py` |
| Sign-up, own application, parent's answer | `backend/app/api/membership.py` |
| Admin screen | `backend/app/api/approvals.py`, `frontend/src/features/admin/components/ApprovalsPage.js` |
| What people see while joining | `frontend/src/features/joining/` |
| `approval_status`, `parent_consent`, `approval_history`, `tenants.join_code` | `database/005_membership_approval.sql` |
| Limits on tries | `backend/app/core/attempts.py`, `database/007_attempt_limits.sql`. Check on the sandbox: `infra/sandbox/check_limits.py` |
| Check of the whole flow on a throwaway copy | `infra/demo/stack.sh up && infra/demo/check_joining.py` |

`ALLOWED_EMAIL_DOMAINS` in `.env` can limit sign-up to certain email domains.
