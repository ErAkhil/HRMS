# Handoff: Monja HRMS (updated 23 December 2026)

Read [CLAUDE.md](CLAUDE.md) first, then this file. [README.md](README.md) holds the rules, setup and known issues.

## Where things stand

- Branch `dev`, last pushed commit `7b3dfb1` ("Company onboarding, scaling to several servers, and access fixes"). It holds all work up to 23 December.
- The owner's servers: web on 3000 (`npm run dev`), API on 3001 (`node dist/src/main`, in its own window titled "Monja API (3001)"). The API runs the build of `7b3dfb1`. Don't stop them, and don't install packages in `backend/` or `frontend/` while they run.
- Data: the local database (`hrms-postgres`, port 5433, database `hrms`) and Supabase both hold the five-company data from `backend/prisma/seed-companies.ts`: 50 people, password `password123`, owner `akhil@monja.com`. Both have every table. The local database also has a few clock-ins, leave and claims from 23 December, and holidays for all five companies (25 Dec 2026; 1 Jan, 26 Jan, 23 Mar and 15 Aug 2027) that Supabase doesn't have.

## Done

- **Stage 1, scaling to about 1,000 companies on several servers:** limits per person and real address, Redis (optional), scheduled jobs on one server, paged lists, database pool and health check, Docker and PM2 deployment files, the backup script with a restore check. Tested: two API servers on one Redis, and a load test with 1,000 companies and 50,000 people (no data crossed between companies; speed figures from a laptop are rough, so repeat them on a real server).
- **Company onboarding:** verified sign-up with a 14-day Pro Max trial, email invitations, CSV import, manager assignment (reports move to someone else when a manager leaves), Get started checklist, soft seat limits, trial expiry.
- **Site and forms:** careers introductions with an admin inbox, honest marketing pages with no made-up figures, themed form errors throughout the app, and a sign-in page that says when the server is down.
- **Bug hunt and review fixes** across every area; the rules are in README.
- **Tasks:** employees see their own tasks, managers their own and their direct reports', HR the whole company. Team Workload is hidden from employees, counted in the database, and says how many people it doesn't show.
- **Owner decisions applied:** "Priority support" became "Email support, reply within 1 business day"; "Dedicated account manager" was removed; leftover temp files deleted; `GEMINI_MODEL` set in `frontend/.env`.
- **Removed:** the daily activity simulator, at the owner's request. It acted only in real time and skipped everything planned before it started. If it's ever wanted again, it must play out every activity of the day, including what it missed.

## Checks on the committed code

- Backend: type check and lint clean, unit tests passing (tasks: 11 of 11 after the last change).
- Frontend: type check clean, lint has only old warnings.
- Browser tests, 23 December: everything that ran passed (171 page checks and 105 other tests; 1 skipped). Five failures and three that didn't run passed after fixes, in reruns of only the affected files.
- The tasks access rule and Team Workload were checked over HTTP on the test copy with every role and two companies (27 checks).

## Still open

- **Lawyer review** of the terms and privacy pages before real customers sign up. They already show a date and contact emails.
- **Owner decisions:**
  - who approves leave for a company's only HR admin;
  - whether managers may edit the whole company's roster (today they can);
  - whether attendance may be set for future dates, and logged when it is;
  - whether HR may change their own salary without an audit entry;
  - how to cancel a scheduled exit;
  - what overtime means on a day that was closed automatically;
  - what happens to attendance when a holiday is added to a day already settled;
  - the push, notification and privacy settings that do nothing yet;
  - whether managers should see only their own meetings;
  - error alerts need a service chosen, such as Sentry.
- **Repeat the load test on a real server** before relying on its speed figures.

## Testing

- Follow "Test on a copy" in CLAUDE.md. Never test on real data.
- The browser tests and probes expect the older demo data: run them with `TEST_COPY_DUMP=d:/akhil/DELL/HRMS/backups/hrms-20261223T013308Z.dump`.
- Live API checks are in `.test-copy/handoff/` (not in git): `probe5` to `probe11`. Each needs `scripts/test-copy.sh up` first; run one at a time.
- The computer has 1–2 GB of free memory, so run one heavy thing at a time.
