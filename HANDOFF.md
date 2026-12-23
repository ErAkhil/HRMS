# Handoff: Monja HRMS (updated 23 December 2026, second session)

## Read this first: the latest session

**Done (nothing is committed).** "Broken now" and most of stage 1 are fixed. Then the owner asked for a data reset and company onboarding.

- **Data:** local `hrms` and Supabase both hold the five-company data from `backend/prisma/seed-companies.ts`: 50 people, password `password123`, owner `akhil@monja.com`. Both have every table, including `signup_requests`, `invitations` and `talent_introductions` (db push done).
- **Built and unit-tested:**
  - Verified company sign-up, with a 14-day Pro Max trial and CompanyProvisioner.
  - Manager assignment, with a departing manager's reports moved on every deactivation path.
  - CSV import (`/employees/import`).
  - Email invitations (Users & Roles, `/invite/[token]`).
  - Get started checklist.
  - Trial expiry job, and soft seat limits (+10% grace).
  - Careers introductions (`/careers/introduce`, `/admin/talent`).
  - Themed form errors app-wide (`components/ui/form-validation.tsx`).
  - The sign-in page now says when the server is down.
  - Honest marketing pages (about, guides, careers, pricing and the rest).
- **Checks:**
  - Backend: tsc and lint clean, 741 jest tests passing.
  - Frontend: tsc clean.
  - Backend rebuilt into `backend/dist`.
- **README** documents all of it ("Bringing a company on board", "Careers introductions", "Known issues"). The CLAUDE.md demo credentials are updated.
- **Bug fixed late:** `main.ts` had a route `json()` middleware named "jsonParser", which made Nest drop its own JSON parser, so every sign-in failed. It is now wrapped (`importJson`). The owner must restart the API (`npm start` in `backend/`) to pick it up.

**Next, in order:**

1. Sign-in as `akhil@monja.com` on the owner's API: confirmed.
2. **Browser tests: every one that ran has passed** (23 December). 171 page checks, and 105 others in the full run. The 5 that failed and the 3 that didn't run passed after fixes, in reruns of only the four affected files. 1 is skipped. Fixed on the way: signed-out forms hid the API's message (`frontend/src/lib/api-refusal.ts`), and the invitation date differed between server and browser.
3. **Daily activity simulator: done, and started on the owner's local database on 23 December at 10:46** at their request. It runs until stopped; its process id is in `scripts/simulator/logs/running.pid`. See `scripts/simulator/README.md`. Holidays were added to all five companies there (not in Supabase): 25 Dec 2026, and 1 Jan, 26 Jan, 23 Mar and 15 Aug 2027.
4. Stage 1 leftovers: done on 23 December. `probe6` passed (65 checks). The load test ran with 1,000 companies and 50,000 people: no data crossed between companies. Speed figures from this laptop are rough; repeat them on a real server. Fixed from it: password checks held up everyone else (`common/utils/password-hash.ts`), and a slow leave query.
5. **Bug hunt, 23 December.** Every area was read and fixed, then tested live on the copy. The rules are in README.
   - Live checks are in `.test-copy/handoff/` (not in git): `probe8-people`, `probe9-accounts`, `probe10-time`, `probe11-work`. They need `test-copy.sh up`, and run one at a time.
   - New browser tests: `frontend/e2e/bug-hunt.spec.ts`.
   - The owner's API on 3001 runs the old build until `npm run build` in `backend/` and a restart.
6. Owner decisions pending:
   - legal review of the terms and privacy text;
   - whether to keep "Priority support" and "Dedicated account manager";
   - whether to commit;
   - who approves leave for a company's only HR admin;
   - whether managers may edit the whole company's roster (today they can);
   - whether attendance may be set for future dates, and logged when it is;
   - whether HR may change their own salary without an audit entry;
   - how to cancel a scheduled exit;
   - what overtime means on a day that was closed automatically;
   - what happens to attendance when a holiday is added to a day already settled;
   - the push, notification and privacy settings that do nothing yet.

---

## Earlier: stage 1 of scaling Monja HRMS

Read [CLAUDE.md](CLAUDE.md) first, then this file. Delete this file when stage 1 is finished.

## Where things stand

- Branch `dev`, last commit `6066249`. **Nothing since then is committed**: a large amount of finished work and the half-finished stage 1 sit in the same files. Never run `git checkout`, `restore`, `reset`, `stash` or `clean`.
- The owner's servers run on 3000 (web) and 3001 (API, an old build). Don't stop them, and don't install packages in `backend/` or `frontend/` while they run.
- `backend/package.json` is ahead of the installed packages (NestJS 11, `ioredis`, `@socket.io/redis-adapter`), so type checks, tests and builds of the backend fail inside `backend/` until `npm ci` is run there. See "How to test".
- **Don't restart or rebuild the owner's app until the web pages under "Broken now" are done.**

## Finished before stage 1 (tested, not committed)

Critical, high and medium fixes; the protected owner account; working calls; Gemini fixed; company separation (super admins manage companies only, never another company's people); complete company deletion; the empty-reply bug in the API client. All 348 unit tests, 73 browser tests (1 skipped) and 171 page checks passed then.

## Stage 1: the goal

Make the app fit for about 1,000 companies (50,000 employees) and able to run on several servers side by side. The owner approved: "Start stage 1".

| # | Part | State |
|---|---|---|
| 1 | Limits per person and real address | Code and unit tests done. Not tested live |
| 2 | Redis: shared limits, sign-outs, plan changes, chat and calls | Done. Tested with two servers on 23 December (`scripts/load/two-servers.mjs`, `two-servers-more.mjs`). Fixed: a hanging Redis hung every request, and a sign-out made while Redis was down left live connections open on the other server |
| 3 | Scheduled jobs run on one server only | Code and unit tests done. Not tested live |
| 4 | Long lists in pages | API done. Half of the web pages still to do |
| 5 | Database pool, health check | Code done. Not tested live |
| 6 | Deployment files | **Not applied** (wrong file name in my script) |
| 7 | Backups, error alerts, load test | Not started |
| 8 | README, CLAUDE.md | Not updated for stage 1 |

Current checks: backend 462 unit tests pass in 45 suites; frontend `tsc` has no errors. No browser test, live check or lint has run on the stage 1 code.

### 1. Limits
- `backend/src/common/utils/extract-ip.ts`: the web server passes the visitor's address in `x-client-ip` and proves itself with `x-internal-key` (`INTERNAL_API_KEY`, the same value in both `.env` files). Without it the address is `req.ip`. `x-forwarded-for` is no longer trusted. `TRUST_PROXY` is the number of proxies in front.
- `frontend/src/lib/client-address.ts` sends those headers; used in `api-client.ts`, `auth.ts`, `register.ts`, `password-reset.ts` and `api/contact/route.ts`. **To do:** the direct API calls in `app/api/ai/chat/route.ts`.
- `backend/src/throttle/request-counter.ts` replaces the library's counter, which never forgot callers and mixed up their counts. It falls back to counting on one server when Redis is down.

### 2. Redis (`backend/src/redis/`)
- Optional: without `REDIS_URL` everything works as before on one server.
- `SessionStateService` and `PlanService` tell the other servers about changes. `RedisIoAdapter` carries socket events. `events.gateway.ts` drops only its own server's sockets. `common/utils/ttl-cache.ts` keeps caches from growing forever.

### 3. Jobs (`backend/src/jobs/job-runner.service.ts`)
- A row in the new `job_locks` table decides which server runs a job. `RUN_JOBS=false` turns jobs off on API servers when a separate worker runs them. All four scheduled jobs use it.

### 4. Lists in pages
Shared pieces: `backend/src/common/dto/page-query.dto.ts`, `common/utils/paging.ts`, `frontend/src/lib/paging.ts`, `components/ui/pagination.tsx`.

Rules: filter, search and sort in the database; `orderBy` ends with `id`; page and filters live in the URL; a changed filter goes back to page 1; a page past the end redirects to the last; totals come from counts, never from the current page; never silently cut a list; keep role and company limits as they are.

| List | API answer now | Web |
|---|---|---|
| Employees, departments | `{items,total,page,pageSize}`, plus `GET /employees/overview` | Written, with `e2e/paging-employees.spec.ts`; needs review |
| Candidates | adds `stageCounts`; `GET /recruitment/board` | Written; needs review and a browser test |
| **Leave requests** | adds `pending`; filters `scope`, `status`, `view`, `leaveType`; `GET /leave/summary` | **Broken now** |
| **Claims** | adds `summary`; filters `status`, `category` | **Broken now** |
| **Meetings** | adds `counts`; `when=upcoming/live/past`; `GET /meetings/count?from=&to=` | **Broken now** |
| **Users & Roles** | adds `userCount`; filter `role` | **Broken now** |

**Broken now:** the web still expects a plain array, and the compiler doesn't notice because `api.get<T>` trusts its type. To fix:
- `lib/actions/leave.ts` `getLeaveRequests`: leave page, approvals page, `employees/_components/employees-action-items.tsx`
- `lib/actions/reimbursements.ts` `getClaims`: `payroll/reimbursements`
- `lib/actions/meetings.ts` `getMeetings`: meetings page, collaboration overview, dashboard
- `lib/actions/admin.ts` `getOrgUsers`: Users & Roles, and `pages/settings` (needs only the counts from `GET /admin/security`)
- `e2e/new-features.spec.ts` reads rows on Users & Roles, so it needs updating too
- Browser tests to write: `paging-leave-claims.spec.ts`, `paging-recruitment-meetings.spec.ts`. New spec files must be added to the list in `scripts/test-copy.sh`.

Review with care: leave approvals (`leave.service.ts` `reach`, `leave-list.logic.ts`, `leave-approvals.service.ts`). Nobody may lose a request they can decide, or see one they can't. The agents were stopped mid-work, so read every list change before trusting it.

### 6. Deployment files
`node .test-copy/handoff/deploy-edits.cjs` from the project root holds the planned edits, now with the right file name (`docker-compose.yml`). **Its first four edits (two spec files, two `.env.example` files) are already applied: remove those `r(...)` calls first, or it stops with an error.** Read it before running. It adds Redis, a job worker and `API_REPLICAS` (2) to Docker Compose, a worker to PM2, and to `scripts/test-copy.sh` the internal key and building with other packages.

### 7. Still to build
- A backup script that also proves the backup restores.
- Error alerts: needs the owner to choose a service such as Sentry.
- A load test on the copy with about 1,000 companies of 50 people, and two API servers on one Redis: chat across servers, sign-out across servers, shared limits, each job run once, Redis stopped and started again.

## How to test

- Follow "Test on a copy" in CLAUDE.md. Never test on real data.
- Packages without touching the owner's install: copy `backend/package.json`, `package-lock.json`, the config files, `src` and `prisma` to a folder outside the project, run `npm ci` and `npx prisma generate` there, and run `tsc` and `jest` there. Such a folder already exists at `C:/Users/akhil/AppData/Local/Temp/claude/s/856597778542/scratchpad/nest11` (Windows may clear it). Point `API_NODE_MODULES` at its `node_modules` for `scripts/test-copy.sh`; the script also needs the edit in part 6.
- `.test-copy/handoff/` holds the live API checks. Run `up` again before each: `probe5` (owner, company separation, deletion, chat), `probe6` (onboarding, reviews), `probe4` (its "old session ended" failure is a wrong expectation), `probe7` (access; its "says why" check reads `message` but the API sends `error`), and `ui.cjs <folder>` (assigning an HR admin). They were written before the lists changed, so checks that read `/admin/users`, claims, leave, meetings or employees as arrays must read `.items`.
- The image `redis:7-alpine` is already downloaded. The computer has 1–2 GB of free memory, so run one heavy thing at a time.

## Order to continue

1. Fix the four broken lists on the web, then review all list changes.
2. Finish the deployment files and `scripts/test-copy.sh`.
3. Run type checks, lint and unit tests, then `up --web`, all browser tests and the live checks.
4. Test two API servers with Redis, then the load test.
5. Write the backup script. Update README and CLAUDE.md (new settings, worker, Redis, paging rules, known issues now fixed).
6. Clean up with `scripts/test-copy.sh down`, then report.

## What the owner's update will need

Stop both servers. In `backend`: `npm ci`, `npx prisma generate`, `npx prisma db push`, `npm run build`. In `frontend`: `npm ci`. Set the same `INTERNAL_API_KEY` in both `.env` files. New tables: `exit_checklists`, `job_locks`. Supabase needs the same change, only with the owner's approval.

## Open questions for the owner

- Commit the work? Asked before, not answered.
- Should managers see only their own meetings?
- Rename the local owner login to `admin@monja.com`? Don't do it without a yes.
- The owner account is still named Sarah Johnson in Supabase.
