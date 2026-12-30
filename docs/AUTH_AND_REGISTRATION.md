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

## In the code

| What | Where |
|---|---|
| Every route is closed to people who aren't approved, except the short list in `may_use()` | `backend/app/auth/tenant_middleware.py`, `backend/app/core/membership.py` |
| Sign-up, own application, parent's answer | `backend/app/api/membership.py` |
| Admin screen | `backend/app/api/approvals.py`, `frontend/src/features/admin/components/ApprovalsPage.js` |
| What people see while joining | `frontend/src/features/joining/` |
| `approval_status`, `parent_consent`, `approval_history`, `tenants.join_code` | `database/005_membership_approval.sql` |
| Check of the whole flow on a throwaway copy | `infra/demo/stack.sh up && infra/demo/check_joining.py` |

`ALLOWED_EMAIL_DOMAINS` in `.env` can limit sign-up to certain email domains.
