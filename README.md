# Monja HRMS

Multi-company HR system: employees, attendance, leave, payroll, performance, recruitment, onboarding and offboarding, chat, meetings, claims and learning.

| Part | Folder | Built with | Port |
|---|---|---|---|
| Web app | `frontend/` | Next.js 16, NextAuth v5, Tailwind CSS | 3000 |
| API and live events | `backend/` | NestJS 11, Prisma 7, Socket.IO | 3001 (`/api/v1`) |
| Database | `docker-compose.dev.yml` | PostgreSQL 17 | 5433 |

The web app never talks to the database. Its server actions call the API, which checks sign-in, role, plan and company on every request.

## Run it locally

You need Node.js 20.9 or later and Docker.

1. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill them in. For the local database, set both `DATABASE_URL` and `DIRECT_URL` to `postgresql://postgres:postgres@localhost:5433/hrms`.
2. Start the database:
   ```bash
   docker compose -f docker-compose.dev.yml up -d
   ```
3. Start the API:
   ```bash
   cd backend
   npm ci
   npx prisma generate
   npx prisma db push
   npm run start:dev
   ```
4. In another terminal, start the web app:
   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

`npm run dev` compiles each page the first time you open it, so it feels slow. To judge real speed, use `npm run build` and then `npm start`.

API docs are at http://localhost:3001/api/docs outside production.

### Demo data

```bash
cd backend
npm run prisma:seed
```

**Warning:** seeding deletes everything in the database first. Check which database `backend/.env` points to before you run it.

All demo passwords are `password123`.

| Email | Role | Company |
|---|---|---|
| `admin@monja.com` | Super admin | Monja Technologies |
| `james.williams@monja.com` | Manager | Monja Technologies |
| `sarah.mitchell@monja.com` | Employee | Monja Technologies |
| `admin@meridian.com` | HR admin | Meridian Health Systems |
| `admin@apex.com` | HR admin | Apex Financial Group |

Databases seeded before the rename use `@unikove.com` instead of `@monja.com`.

**Five-company data.** `backend/prisma/seed-companies.ts` empties a database and loads five PRO_MAX companies with 10 people each: an admin, an HR admin, two managers, and three employees under each manager. It refuses to run unless `CONFIRM_WIPE` names the database:

```bash
cd backend
CONFIRM_WIPE=hrms DATABASE_URL=<url> npx tsx prisma/seed-companies.ts
```

| Email | Role | Company |
|---|---|---|
| `akhil@monja.com` | Super admin (owner) | Monja Technologies |
| `jyotika@infosys.com` | HR admin | Infosys |
| `neha.kapoor@unikove.com` | HR admin | Unikove Technologies |

Netsmartz LLP and IBM follow the same pattern. Everyone else's email is `first.last@<company domain>`.

**Data for every feature.** `backend/prisma/demo/fill.ts` adds about three months of history (from 1 Oct 2026) on top of the five-company data:
- **People:** grows each company to about 26 people with new departments, joiners, leavers and an upcoming exit.
- **Three more companies, one per smaller plan:**
  - Saffron Leaf Studio, Basic: `devika.rathore@saffronleaf.in`
  - Vayu Logistics, Pro: `kunal.malik@vayulogistics.in`
  - Kalpa Health Systems, Pro+ on trial: `aparna.gokhale@kalpahealth.in`
- **Every feature the plan allows:**
  - attendance, breaks, idle time and corrections
  - leave and approvals
  - timesheets, projects and tasks
  - payroll for October and November, computed with `payroll.logic.ts`
  - claims, reviews, goals, courses, jobs and candidates
  - surveys and kudos
  - channels, chats, calls and meetings
  - announcements and tickets
  - letters, documents and assets
  - audit, email and activity logs

The fill only adds rows, each with a fixed `demo_` id, so a second run adds nothing. The one exception: it replaces the day-end job's automatic absences ("No clock-in recorded") with real days. It also turns idle tracking on for Pro Max companies. December payroll is left for HR to run. It refuses to run unless `CONFIRM_FILL` names the database:

```bash
cd backend
CONFIRM_FILL=hrms DATABASE_URL=<url> npx ts-node --transpile-only prisma/demo/fill.ts   # or name modules: people setup time money growth comms
DATABASE_URL=<url> npx ts-node --transpile-only prisma/demo/coverage.ts                 # read-only: rows per table per company, flags empty features
```

The local database and Supabase hold the five-company data plus this fill (run on 29 Dec 2026). The browser tests expect the older `seed.ts` data, so run them on the test copy restored from a backup (`TEST_COPY_DUMP`, see [CLAUDE.md](CLAUDE.md)).

### AI assistant keys

Put at least one key in `frontend/.env`, then restart the web app: `GEMINI_API_KEY`, `GROQ_API_KEY` or `ANTHROPIC_API_KEY`. If one provider fails, the assistant tries the next. `AI_PROVIDER` chooses which goes first. `GEMINI_MODEL` picks the Gemini model (default `gemini-3.5-flash-lite`); Google retires models, so check the name if the assistant stops answering. The company also needs the Pro Max plan.

The assistant can submit a leave request when someone asks for one. It asks for missing dates first, and the request goes through the normal approval.

## Updating an existing install

Stop both servers first, because Windows locks files that are in use. Then:

```bash
cd backend
npm ci
npx prisma generate
npx prisma db push
npm run build
cd ../frontend
npm ci
```

`prisma db push` adds these tables:

| Table | Without it |
|---|---|
| `exit_checklists` | Offboarding pages and lifecycle reminders fail |
| `job_locks` | Scheduled jobs (attendance day end, reminders, expired exits, activity log pruning) never run |
| `signup_requests` | Company sign-up fails |
| `invitations` | Inviting people by email fails |
| `talent_introductions` | The careers form and Talent introductions fail |
| `salary_revisions` | Salary changes and payroll fail. After adding it, give each employee a first row: their current salary from their start date |

Then put the same `INTERNAL_API_KEY` in `backend/.env` and `frontend/.env` (generate one with `openssl rand -base64 32`). Without it, sign-in limits count every visitor as one. See [Sign-in limits](#sign-in-limits).

A hosted database such as Supabase needs the same `prisma db push` and the same data backfill. The owner keeps the local database and Supabase in step: apply every schema change to both, with a backup of each first.

## Running on several servers

One API server needs nothing new. To run several side by side, give them all the same Redis.

| Setting | File | What it does |
|---|---|---|
| `REDIS_URL` | `backend/.env` | Shared Redis. Empty means one server |
| `RUN_JOBS` | `backend/.env` | `false` on API servers when a separate worker runs the scheduled jobs. Default `true` |
| `DATABASE_POOL_SIZE` | `backend/.env` | Database connections per API process. Default 20 |
| `TRUST_PROXY` | `backend/.env` | Number of proxies in front of the API: 0 without one, 1 behind nginx |
| `INTERNAL_API_KEY` | both `.env` files | Lets the web app pass on each visitor's address. Must be the same in both |
| `API_REPLICAS` | Docker Compose | Number of API containers. Default 2 |
| `API_INSTANCES` | PM2 | Number of API processes. Default 1 |

**What Redis carries:** rate-limit counts, sign-outs and deactivations, plan changes, and chat and call events, so two people on different servers can still message and call each other.

**Without Redis**, or while it is down, everything still works on one server. With several servers and no Redis:

- Rate limits count on each server separately, so they are looser.
- A deactivation takes up to 30 seconds to stop requests on the other servers, and up to a minute to close their open live connections. A sign-out is seen by the other servers within 3 seconds. A plan change takes up to a minute.
- Chat and calls only reach people connected to the same server.

`GET /api/v1/health` answers 503 when the database is unreachable, so a load balancer stops sending people there. When Redis is down it still answers, with `"status": "degraded"`. If Redis hangs instead of stopping, commands give up after half a second and limits are counted on each server for five seconds before trying again.

**Scheduled jobs** run on one server at a time: each server's timer fires, but only the one that takes the job's row in `job_locks` does the work. If that server dies mid-job, its claim on the job runs out after two minutes and another server takes the next turn. Docker Compose and PM2 run a separate worker (`worker`, `unikove-worker`) with `RUN_JOBS=true` and set `RUN_JOBS=false` on the API servers. The worker gets no visitors.

**nginx** finds the API containers when it starts. Restart nginx after changing `API_REPLICAS`.

**No sticky sessions needed.** The browser connects for live events over WebSockets only, never long polling, so any API server can take any connection.

**Database connections:** every API process and the worker opens up to `DATABASE_POOL_SIZE` connections. All of them together must stay under the database's limit. For example, 2 API containers and the worker at 20 each use up to 60. PostgreSQL allows 100 by default; hosted databases often allow fewer.

## Deploying with Docker

`docker-compose.yml` runs nginx, the web app, the API (`API_REPLICAS` copies), the worker and Redis. It has no database: use a hosted one or PostgreSQL on the server. Local development doesn't use this file.

**1. Settings.** Copy `deploy.env.example` to `.env` in the project root and fill it in. Compose stops with a message if a required one is missing.

| Setting | What it does |
|---|---|
| `DOMAIN` | Public host name, such as `hr.example.com`. Sets nginx, the certificate path, CORS, sign-in, email links and the browser's live-events address |
| `DATABASE_URL` | The database as seen from a container. Never `localhost` or `127.0.0.1`. For PostgreSQL on the same server, use `host.docker.internal` and let it accept connections from the Docker network |
| `DIRECT_URL` | Only if schema changes need another address (Supabase's direct port 5432). Default `DATABASE_URL` |
| `API_REPLICAS` | Number of API containers. Default 2 |

Fill in `backend/.env` and `frontend/.env` for the secrets (JWT, `INTERNAL_API_KEY`, `AUTH_SECRET`, SMTP, AI keys). Compose replaces their database, Redis and localhost addresses, so leave those as they are. `DOMAIN` and the push key are built into the web image: run `docker compose build web` after changing either.

**2. Build and apply the database schema.** The schema is never applied by itself. Run this on the first deploy, and whenever an update changes `backend/prisma/schema.prisma`, before starting the new API:

```bash
docker compose build
docker compose --profile tools run --rm migrate          # npx prisma db push
```

It stops instead of deleting data. If it reports data loss, stop and decide by hand. Run it on a hosted database only with the owner's approval.

**3. Certificate, first time only.** nginx won't start with HTTPS until the certificate exists, so start it on plain HTTP first. Point the domain's DNS at the server, then:

```bash
NGINX_SITE=acme-only.conf docker compose up -d           # everything, nginx on HTTP only
docker run --rm -v /etc/letsencrypt:/etc/letsencrypt -v /var/www/certbot:/var/www/certbot \
  certbot/certbot certonly --webroot -w /var/www/certbot -d hr.example.com --email you@example.com --agree-tos
docker compose up -d --force-recreate nginx              # now with HTTPS (nginx/unikove.conf)
```

To renew, run the same `docker run` with `renew` in place of everything after `certbot/certbot` from cron (for example weekly), then `docker compose exec nginx nginx -s reload`. Behind Cloudflare or another proxy that handles HTTPS, change the certificate lines in `nginx/unikove.conf` instead.

**4. Updates.**

```bash
git pull
docker compose build
docker compose --profile tools run --rm migrate          # only if the schema changed
docker compose up -d
```

**5. Scaling.** Set `API_REPLICAS`, run `docker compose up -d`, then `docker compose restart nginx` so nginx finds the new containers. Keep the database connection limit in mind (see above).

**PM2 instead of Docker:** put `DOMAIN=` in the root `.env` too, install `nginx/upstreams.local.conf` as `conf.d/upstreams.conf`, and fill in the domain with `envsubst` as described at the top of `nginx/unikove.conf` (start with `nginx/acme-only.conf` until the certificate exists). Then run `./scripts/deploy.sh schema` (first time and after schema changes) and `./scripts/deploy.sh`. Logs go to `logs/` in the project root.

## Who can do what

| Action | Employee | Manager | HR admin | Super admin |
|---|---|---|---|---|
| See other companies | No | No | No | Yes |
| See and manage users and roles | No | No | Own company | Own company |
| Create, delete or change the plan of a company | No | No | No | Every company |
| Create or deactivate a super admin | No | No | No | Yes |
| Offboard someone | No | Direct reports, except HR and super admins | Own company, except super admins | Own company |
| Read review scores and comments on a profile | Own | Own, direct reports, and reviews they wrote | Own company | Own company |
| See team performance and analytics | No | Company averages, plus names, scores and goals of direct reports only | Own company | Own company |
| Change someone's attendance status (past days only, audited) | No | Direct reports, never their own | Own company, never their own | Own company, never their own |
| Set and copy roster shifts | No | Direct reports | Own company | Own company |
| See and approve claims | Own, can't approve | Own and direct reports | Own company | Own company |
| See where someone clocked in | Own | Own and direct reports | Own company | Own company |
| Set someone's manager | No | No | Own company | Own company |
| Run payroll | No | No | Yes | Yes |
| See tasks on the board and lists | Own (assigned or created) | Own and direct reports' | Own company | Own company |
| See team workload | No | Direct reports | Own company | Own company |
| Create, edit and delete projects (only empty ones can be deleted) | No | Yes | Yes | Yes |
| Give a task to someone, or move it | Only themselves, when creating | Themselves and direct reports | Own company | Own company |
| Edit, finish or delete a task | Ones they created or are assigned (delete: created) | Tasks they can see | Own company | Own company |
| See /reports | No | Their team | Own company | Own company |
| See meetings | Ones they join or scheduled | Ones they join or scheduled | Own company | Own company |
| Post, edit and close jobs | No | No | Own company | Own company |
| Score a review | The person's current manager | The person's current manager | Own company | Own company |
| Start onboarding, tick its tasks | No | Direct reports | Own company | Own company |
| Tick exit tasks | No | Direct reports, except HR and super admins | Own company, except super admins | Own company |
| See why a colleague is on leave | No, only "On leave" | Direct reports | Own company | Own company |
| Open someone's documents (ID, bank, certificates) | Own, plus company documents | Own, plus company documents | Own company | Own company |
| Issue HR letters, edit letter templates | No, reads own letters | No, reads own letters | Own company | Own company |
| Manage and assign company assets | Sees own | Sees own | Own company | Own company |
| See helpdesk tickets and internal notes | Own tickets, no internal notes | Own tickets, no internal notes | Own company | Own company |
| Post announcements, see who confirmed | No | No | Own company | Own company |
| Create pulse surveys, see results | No, answers them | No, answers them | Own company, only with 3+ answers | Own company, only with 3+ answers |
| Approve timesheets, see the hours report | No | Direct reports, never their own | Own company, never their own | Own company, never their own |

Nobody can offboard or deactivate themselves, score their own review, approve their own claim, or change their own manager, role or attendance status. Nobody changes their own salary either, unless they are the company's only active HR or super admin. HR can't edit a super admin's record. Every salary change is in the audit log. An open review moves with the person: if their manager changes, the new manager scores it. People without a manager are reviewed by another HR admin, or a super admin if there is none.

Starting onboarding again for someone who already finished it creates a new checklist and keeps the old one.

**The owner account** is the super admin that signs in as `akhil@monja.com` (`admin@monja.com` or `admin@unikove.com` in older databases). Nobody can deactivate, demote or offboard it, reset its password, or delete its company. Only the owner can edit its profile. The rule is in `backend/src/auth/owner-account.ts`. It covers the app and API, not someone with direct database access.

**Each company's data is its own.** Users, roles, logins, workflows and audit logs show only the viewer's own company, for super admins too, and the API refuses changes to anyone else's.

**Super admins manage companies, not their people.** Organizations shows each company's name, plan, user count and created date, 25 to a page with search and filters. A super admin can create a company, change its plan or delete it. A company with no active HR admin is marked "Needs admin", and a super admin can assign one: a new person gets a one-time password, and someone already in that company is promoted (if they never signed in, they get an invitation). Seat limits apply when an inactive person is promoted. If the company has HR admins but none of them ever signed in, a super admin can send the invitation again or name someone else. That switches off the admins who never signed in, cancels their invitations and moves their reports. Once an active admin has signed in, the API refuses both.

Deleting a company removes everything it owns, with no way back. Every super admin can do this to every company except the owner's, so give a customer's own admin the HR admin role instead.

**Deactivating someone**, resetting their password or signing out everywhere ends their sessions and live chat connection straight away. Deactivating also records today, in the company's time zone, as their last working day (an earlier day stays, a later one moves to today), cancels their pending leave and approved leave that hasn't started, rejects their pending claims, and they can no longer head a department. Requests of people who left can't be approved. Reactivating someone cancels any exit and its checklist and gives them an active manager: the nearest active one up their old chain, or none. Nobody can change their own role.

**Exits** can be cancelled by HR from the exit details (Cancel exit); a manager can start an exit for a report but not withdraw it; to move a date, cancel and start again. Two HR admins starting the same exit at once get one exit. Starting an exit lists the company assets the person still holds. The job that closes exits whose last day has passed runs every hour, so each company's own midnight counts.

**Signing out** ends that sign-in on the API too: its refresh token stops working (other devices stay signed in), recorded in the `sessions` table. Its access token stops working at once on every server, and its open live connections (chat, calls) are dropped; with Redis down, other servers notice within 3 seconds. Changing or resetting a password closes every open reset link and invitation.

**Show me in the directory**, when switched off, hides the person from the employee list, the org chart, search and their profile page for colleagues; HR, super admins and their own manager still see them. Search results can take 30 seconds to catch up.

**Notification settings** work: switching off leave, overdue tasks or performance reviews removes them from the bell, and leave off also stops leave emails to that person (the company HR inbox still gets new requests). Browser notifications show unread bell items when the browser syncs; nothing is sent while it is closed.

**Private channels** are visible only to their creator and members. Only public channel names must be unique, so creating a channel never reveals that a private one has the same name. Any member can add a colleague. Reading a public channel doesn't make someone a member: they join it, or become one by posting, and can leave any channel except a private one they created. People can delete their own messages. Direct messages to someone who has left are refused; the old chat stays readable.

**Meetings** take only http(s) links. Nobody invited can be booked into two meetings at the same time (the organiser counts only if they invited themselves), and a meeting can't start in the past or have a blank title.

**Search** shows only what the person could open. Employees find their own tasks, leave, goals and meetings, and colleagues by name. Managers also find leave they may approve and their direct reports' goals. Jobs and candidates are for HR.

**Candidates**: a job takes each email once (case ignored), so a double click or two recruiters at once add one row. The same person may apply to other jobs. A closed job takes no new candidates.

**Calls** ring on every page and in every open tab; answering or declining in one stops the others. An unanswered call stops after 45 seconds. If one side loses the connection for more than about 6 seconds, the call ends for both. Every 2 minutes a job closes calls nobody ended: one still ringing after 2 minutes becomes missed, an answered one with nobody connected for 3 minutes ends, and any call ends at 12 hours.

### Plans

The API refuses features outside the company's plan. The limits match the sidebar menu.

| Plan | Adds |
|---|---|
| Basic | Employees, attendance, leave, calendars, announcements, reading one's own payslips from earlier runs |
| Pro | Payroll with PF, ESI, professional tax and TDS, tax declarations and Form 16, claims, tasks, timesheets, performance, documents and HR letters, helpdesk, recognition, pulse surveys |
| Pro Plus | Recruitment, learning, reports, payroll and performance analytics, company assets |
| Pro Max | Onboarding and offboarding, channels, direct messages, meetings, AI assistant |

### Sign-in limits

Each account can try to sign in 10 times a minute, whatever token the request carries. One person reaching the limit doesn't block anyone else. Other requests are limited to 120 a minute per session.

Limits by address use the visitor's real address. Every API call comes from the web server, so the web server passes the visitor's address in `x-client-ip` and proves it is the web server with `x-internal-key` (`INTERNAL_API_KEY`). The API ignores `x-client-ip` without the right key, and never trusts `x-forwarded-for`. Without the key, every visitor counts as the web server's address: 200 sign-ins a minute for everyone together.

Set `TRUST_PROXY` to the number of proxies in front of the API (1 behind nginx), so calls that don't come through the web app are counted by the right address too.

## Bringing a company on board

**Sign-up needs a verified email.** `/register/company` asks for the company and admin details, then emails a 6-digit code. The code lasts 15 minutes; five wrong tries end the request, and a resend replaces the old code. `signup/start` also returns a random token that `signup/verify` and `signup/resend` need, so only the browser that started a sign-up can finish it. Every answer, also to a wrong code, is the same whether or not the address is free, and an address that already has an account gets a "sign in instead" email, so nobody can find out who has an account. `POST /auth/register-org` is gone (410).

**New companies start with a 14-day Pro Max trial** (a `trialing` subscription). Three days before the end, its HR admins get a reminder. When it ends, an hourly job moves the company to Basic and emails them; nothing is deleted. A super admin who sets a plan during the trial ends the trial, and that plan stays. HR and super admins see the days left in a banner and on the upgrade page.

**Every new company gets the same start**, whether it signs up or a super admin creates it: a General department, a #general channel, the admin's employee record, the chosen time zone and Monday to Friday work days. A super admin who creates a company doesn't type a password: the admin gets an emailed invitation.

**Get started checklist.** HR and super admins see a checklist on the dashboard until it is done or dismissed: company profile, at least two departments, three employees, managers set, a leave policy saved, this year's holidays, and a teammate signed in. Every plan has it.

**Managers.** HR and super admins set "Reports to" when adding or editing someone, or for up to 200 people at once (`PATCH /employees/manager`). The manager must be an active person in the same company, nobody can report to themselves, and changes that would make a loop are refused. Every change is in the audit log. Someone picked as a manager can approve leave and claims only if their role is Manager, HR admin or super admin; the picker warns when they are an Employee.

**When a manager leaves**, from their profile, from Users & Roles, or by offboarding (including the nightly job for exits whose last day has passed), their active reports move in the same transaction. The profile and Users & Roles dialogs ask who they should report to. Otherwise the reports move to the leaver's own manager if that person is active in the same company, or are left without a manager. Every move is in the audit log.

**Invitations.** In Users & Roles, HR sends an invitation to anyone who has never signed in, one at a time or "Invite everyone not yet signed in". The link works once and lasts 7 days, and resending replaces it. The person sets their own password and lands on the dashboard. Every plan has invitations. An invitation whose email could not be sent is reported as failed and its link is closed, so it can be sent again. Until SMTP is set up, emails are not sent: only their subject goes to the Email Log, and the API console prints the text.

**CSV import.** `/employees/import` adds up to 2,000 new people (5 MB) at once for HR and super admins. Download the template, pick the file, and fix every error the preview lists; the import is all or nothing and never changes people who already exist. Columns: firstName and email (required), lastName, role (Employee, Manager or HR admin), title, department (missing ones are created), managerEmail (someone in the file or already in the company), joinDate (YYYY-MM-DD), annualSalary, phone. Imported people sign in through an invitation. A super admin may import into another company only while it has no active admin, and that is logged.

**Seat limits** are soft. Basic includes 10 active employees, Pro 100, Pro Plus 500, Pro Max unlimited. From 80% HR sees a warning; past the limit, adding is still allowed up to 10% more (at least 2), and after that new people are refused with a link to Upgrade. Nobody already in the company loses access, also after a downgrade.

## Careers introductions

There are no open roles, so `/careers/introduce` lets anyone introduce themselves. They get a thank-you email, the team gets the details at `CAREERS_INBOX` (if set), and super admins review them under Talent introductions: status, private note, or delete permanently (the audit log keeps only a masked name and email). Limits: 3 a day per email and 5 an hour per address; a repeat from the same email within 30 days is not stored again.

## Dashboards

| Dashboard | Who | Shows |
|---|---|---|
| My Dashboard (`/dashboard`) | Everyone | Their own profile (manager, tenure, schedule), this month's attendance, upcoming leave, their pending requests, tasks, latest processed payslip, next holidays, plus the clock-in, leave balance and calendar widgets |
| Company Dashboard (`/dashboard/hr`) | HR admins and super admins, own company only | Headcount, joiners and leavers this month, attrition, today's attendance by status and who hasn't clocked in, every pending approval, payroll this month, hiring, onboarding, scheduled exits, departments, work anniversaries |
| Manager View, Leadership View | Managers; HR and super admins | Direct reports; company trends |

- HR admins and super admins land on the Company Dashboard after signing in, unless the sign-in link names another page.
- "This month" and "today" are the company's, in its time zone. Working days follow the company work week and skip holidays that aren't optional.
- Sections for features the company's plan doesn't include are hidden.
- Hiring figures use when a candidate was last moved, because candidates have no hire date.

## Documents, assets, helpdesk and engagement

- **Documents** are kept in the database, at most 2 MB each, as PDF, PNG, JPEG or WEBP; the file's first bytes must match its type. Employees upload their own; HR uploads for anyone or for the whole company. Managers never see their reports' papers. Only HR verifies, and a verified document can only be deleted by HR. Downloads go through `/api/documents/<id>` on the web server.
- **HR letters** are filled from templates with placeholders such as `{{employee.name}}` and `{{company.name}}`; unknown placeholders are refused when a template is saved. An issued letter keeps its text even if the template changes later. Letters print or save as PDF from the browser.
- **Assets** are assigned only when available and only to active people in the company. Assets still held by someone who left are flagged so HR can recover them.
- **Helpdesk** tickets are numbered per company. HR can add internal notes that the person who raised the ticket never sees, and assigns tickets only to HR admins or super admins.
- **Announcements** can target one department and ask everyone to confirm they have read them (for policies). HR sees who hasn't confirmed. Changing the title or text of one that needs confirming asks everyone again. If its department is deleted it shows "Deleted department" and HR picks a new audience; a department with active people or announcements can't be deleted. Department names are unique per company, whatever their case.
- **Recognition**: anyone can thank an active colleague with a badge, up to 10 times a company day. The leaderboard lists the top 8 and says how many people were recognised.
- **Pulse surveys** store who answered apart from what they answered, with no link between the two. Results appear at 5 answers and then change only in steps of 5 while the survey is open, so comparing two views never singles out one answer.
- **Timesheets** run Monday to Sunday in the company's time zone. A week can be edited while it is a draft or was sent back; once submitted it is locked. Hours can be logged against open company projects and one's own tasks (a task logged before it was reassigned stays usable), only for days the person was employed. A task with hours on a submitted or approved week can't be deleted. The person's manager or HR approves; nobody approves their own.

## How attendance works

- The day-end job never marks someone absent before the company existed or outside their employment.
- Status changed by hand: past days within the person's employment only, marked "Set manually" and audited. Adding a holiday removes that day's automatic absences, not ones set by hand or with a note, and the reply says how many it removed and kept.
- Check-in and status events reach only the person, their manager and HR.
- The payroll export counts present and half days on working days only; work on weekends and holidays is in its own column.

## How leave works

- Leave can't start before someone's start date or end after their last day.
- Full-day leave can't be applied for or approved on a day the person clocked in: they ask for an attendance correction first. Work from home and half days are exempt.
- Each level of an approval chain is decided by its own approver. A level that names a person is decided only by them or their active stand-in; HR steps in only if that person left or lost their approver role. Nobody decides two levels of one request while someone else could. A stand-in who is demoted or deactivated stops approving.
- A chain is the company default only when HR ticks Default; otherwise people without a chain go to their manager, then HR.
- HR admins and super admins can't approve their own leave unless nobody else could.
- Removing, moving or making optional a holiday that would push someone's balance below zero is refused. Removing, moving or making optional a past holiday settles that day again at once, as the nightly job would: people who didn't clock in and weren't on leave are marked absent, and the reply says how many.

- Someone marked absent can still clock in. Their status becomes present or late.
- A work schedule that ends before it starts is an overnight shift, up to 16 hours. All of it counts on the day it starts.
- Clocking out of an overnight shift works until 4 hours after it ends. After that it closes automatically at the scheduled end time.
- Day shifts left open close automatically at 11:59 PM.
- The morning, evening and night roster is only a plan. Clocking in follows the person's work schedule.
- After one approved half day of leave, the person still clocks in for the other half. Two approved halves are a full day of leave. While a half is waiting for approval, the day stays blank.
- A correction can't be requested or approved for a day of approved leave. An approved one replaces the whole day, and its saved break times are removed.
- Each finished break is saved with its start and end (`break_periods`), including one still running at clock-out or at the automatic close. The attendance card and the Attendance page draw the day as a bar: worked time, each break at its real time, idle time taken off as "away", and a pulsing piece while on a break. Breaks taken before 23 Dec 2026 have no saved times and are listed as a total. Pay rules still use the record's total break minutes.
- Changing the work days counts current and future leave again; leave that is over keeps its count. Adding or removing a holiday recounts the leave that covers that day.
- "Today" on dashboards, tasks, meetings and the roster is the company's day. A manager's dashboard covers direct reports only.
- A task is overdue from the day after its due date.
- Team Workload on the tasks page lists the 8 people with the most tasks and says how many more have tasks and how many have none.
- A finished task keeps its last-changed time as its completion time (there is no separate column), so editing it later doesn't count it as finished today.
- Task counts on dashboards (pending, done, overdue) cover the person's own tasks; HR and super admins see the whole company. Pending means not done. An account with no employee record, other than HR, sees zeros.

## How payroll works

Salaries are stored as **annual gross**. A month is worked out by `statutoryPay()` in `backend/src/payroll/statutory-pay.logic.ts`; the rules are in `backend/src/payroll/statutory/`, and every rate is in `rules-fy2026.ts` alone. Decisions and reasons: [docs/statutory-payroll-plan.md](docs/statutory-payroll-plan.md).

**A chartered accountant has not reviewed these rules yet.** Check them, and a few sample payslips, before a real company runs payroll on them.

- Gross pay for a full month is one twelfth of the annual salary.
- Gross is split into basic, HRA and allowances. By default basic is gross ÷ 1.5 and HRA 40% of basic (Payroll Settings can set basic as 50–90% of gross and the HRA share).
- **PF**: 12% from the employee on the PF wage; the employer's 12% is EPS (8.33% of up to ₹15,000) and EPF (the rest). The PF wage is the labour-code wage (basic, plus anything over 50% of gross that sits outside basic), capped at ₹15,000 unless the company pays on the full basic. Sources disagree on whether the ceiling rose to ₹25,000 in September 2026, so the ceiling is a setting.
- **ESI**: 0.75% from the employee and 3.25% from the employer, when the labour-code wage is up to ₹21,000. Cover is fixed for each April–September and October–March period by the first month of it.
- **Professional tax** comes from the office the person is linked to (state, monthly amount, and a February amount where the state charges more). No office, or an office in Chandigarh or Delhi, means none.
- **Income tax (TDS)**: each person is on the new regime unless they chose the old one. They may change once a financial year, until the company's cut-off day (30 April by default); HR may set it any time. The year's tax is projected from pay already received this financial year (earlier payslips, plus pay from before Monja that HR enters as earlier income), this month, and the current salary for the months left. TDS is what is still owed, spread over the months left including this one. New regime: ₹75,000 standard deduction, slabs from 4 lakh, no tax up to 12 lakh of taxable income (with marginal relief above it). Old regime: ₹50,000 standard deduction, professional tax, HRA exemption on rent, and approved declarations (80C including employee PF up to ₹1.5 lakh, 80D, home-loan interest, NPS, education loan, donations). Surcharge above 50 lakh and 4% cess in both.
- **Declarations**: employees on the old regime declare savings with proof (a document of type Tax proof) on My Tax. HR approves (possibly a lower amount) or rejects with a note; nobody reviews their own. Only approved amounts count.
- **Form 16 Part B** and a yearly statement print from My Tax and, for HR, from Tax by Person. HR sees the PF, ESI, professional tax and TDS totals of each run, with a CSV, on "PF, ESI & TDS".
- **Filing files** ("PF, ESI & TDS", per run): the EPFO ECR 2.0 text file to upload on the unified portal, an ESI CSV to paste into ESIC's monthly contribution Excel template (days paid, wages, reason code 2 and last day for leavers), and professional tax by office. People with a missing or malformed UAN, ESI number or PAN are left out of a file and listed under it. HR records the challan that paid each month's TDS (BSR code, deposit date, serial) on the same page.
- **TDS returns (24Q)**: the TDS Returns page shows each quarter's months, challans and gaps (TAN or company PAN missing, a month without a challan or paid short, someone with TDS but no PAN) and gives the challan sheet, the deductee sheet (Annexure I) and, in Q4, the salary sheet (Annexure II) as CSVs to import into Protean's Return Preparation Utility, which makes the file to upload. Only processed runs count. Category is G for everyone, because date of birth and gender aren't stored. TAN and company PAN are set on Payroll Settings.
- Each deduction is rounded to the nearest rupee. TDS never takes net pay below zero; the full amount owed is kept on the payslip.
- Joiners and leavers are paid for the working days they were employed. Working days follow the company's work week and holidays.
- Approved unpaid leave appears under "Other deductions".
- Claims: the owner can edit or withdraw a pending one. The same claim twice within 2 minutes is refused, and dates must be within the last year and after the start date.
- PF, ESI and professional tax are worked out on what was earned after unpaid leave.
- Someone deactivated without a planned exit is paid up to that day. People deactivated before 23 December 2026 may have no last day, and a run leaves them out: check them first.
- Payroll runs once per month and can't be run for a month that hasn't started in the company's time zone. A failed run saves nothing.

Example: 180,000 a year gives 15,000 gross for a full month: basic 10,000, HRA 4,000, allowances 1,000; PF 1,200, ESI 113, no TDS on the new regime and no professional tax, so 13,687 net. The employer also pays EPF 367, EPS 833 and ESI 488.

**Limits to know about:**

- Payslips from runs before statutory payroll (October and November 2026 on databases filled before it) used a flat 10% tax and 12% PF of basic; they keep those amounts and show no regime.
- Not built: the FVU file for 24Q itself (Protean's utility makes it from the CSVs), Form 16 Part A (it comes from TRACES), rounding of taxable income to ₹10, senior-citizen slabs, the 80G and 80D sub-limits, and professional tax by state slab (HR enters each office's amount).
- Each month is paid at the annual salaries in force on its days, from the salary history (`salary_revisions`). A salary change can be dated (`salaryEffectiveFrom`): by default today in the company's time zone, never before the start date, at most a year ahead, and never in or before the latest month payroll has run, because those payslips can't be redone (the reply names the first day allowed). The same day twice replaces that entry.
- A change in the middle of a month splits it by calendar days: the sum of (annual / 12) × days at that rate / days in the month. The joining or leaving share of working days and unpaid leave then apply as before.
- A future-dated change becomes the current salary on its day (hourly job `salary-revisions-due`). Someone with no history is paid their current salary.
- HR and the person see the history on the profile (`GET /employees/:id/salary-history`).
- Absences are not deducted. The monthly attendance export lists them.
- Unpaid leave approved after a run isn't picked up, and a run can't be redone.
- Runs processed before December 2026 treated the annual salary as monthly pay, so their amounts are far too high.

## Billing

Companies pay for a plan online with Razorpay (cards, UPI, netbanking) on the Upgrade page, for 1, 3 or 12 months. Prices include 18% GST: ₹2,499 is ₹2,117.80 plus ₹381.20 GST. Prices and the GST rate live only in `backend/src/billing/billing.logic.ts`, and the payment history shows the GST part of each payment. A payment is applied once, whether the browser or Razorpay's webhook reports it first, and every server sees the new plan. Downgrades aren't sold, nor a plan with fewer seats than the company's active people. When a paid period ends and 3 days of grace pass, the company returns to Basic; the Upgrade page warns from 7 days before. Companies whose plan a super admin set by hand are never changed by this.

To go live:

1. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the API's environment (test keys start `rzp_test_`; live keys need Razorpay's approval).
2. In the Razorpay dashboard add a webhook to `https://<api-domain>/api/v1/billing/webhook` for `payment.captured`, `payment.failed` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Turn on automatic capture in Razorpay's payment settings.
4. Restart the API and pay once with a test card or test UPI.

**Invoices.** Each paid payment gets a GST invoice, numbered in one series per financial year for all companies (MJ/26-27/00001), issued in the same transaction that marks it paid and printable from the payment history. Same state as the seller: CGST 9% + SGST 9%; another state: IGST 18%. The buyer's legal name, address, GSTIN and state are set under Billing details on the Upgrade page and frozen on each invoice. Set the seller in the API's environment: `BILLING_SELLER_NAME`, `BILLING_SELLER_GSTIN`, `BILLING_SELLER_ADDRESS`, `BILLING_SELLER_STATE_CODE` (else from the GSTIN), `BILLING_SAC` (998314 by default; a CA should confirm it) and `BILLING_INVOICE_PREFIX`. Without a valid seller GSTIN the document is a payment receipt, not a tax invoice. Credit notes for refunds aren't built.

## Long lists

Every long list loads one page at a time: 25 rows by default, at most 100 (`pageSize`). Search and filters run in the database. The web pages keep the page and filters in the address, go back to page 1 when a filter changes, and move to the last page when the page asked for is past the end. Totals and counts come from the whole list, never from the page shown.

| Endpoint | Filters | Also returns |
|---|---|---|
| `GET /employees` | `search`, `departmentId`, `sort` (`name`, `newest`) | Totals from `GET /employees/overview` |
| `GET /leave/requests` | `scope` (`mine`, `approvals`), `status`, `view` (`open`, `history`), `leaveType`, `search` | `pending`; totals from `GET /leave/summary` |
| `GET /reimbursements` | `status`, `category`, `search` | `summary`: pending and approved counts and amounts, and the total |
| `GET /recruitment/candidates` | `jobId`, `stage`, `search` | `stageCounts`; the pipeline from `GET /recruitment/board` |
| `GET /meetings` | `when` (`upcoming`, `live`, `past`) | `counts`; `GET /meetings/count?from=&to=` |
| `GET /admin/users` | `role`, `search` | `userCount` |
| `GET /organizations` (super admins) | `search`, `plan`, `needsAdmin` | `planCounts`, `needsAdminCount`. Always 25 a page |

Each answers `{ items, total, page, pageSize }` plus the extras above. Channel and direct messages load the newest first, and older ones on request.

## Checks

```bash
cd backend && npm run lint && npm run typecheck && npm test
cd frontend && npm run lint && npm run typecheck && npm run build
```

To run the app and all browser tests on a throwaway copy of the local database, without touching your data or dev servers:

```bash
bash scripts/test-copy.sh up --web
bash scripts/test-copy.sh e2e
bash scripts/test-copy.sh down
```

The copy runs the packages installed in `backend/node_modules`, so run `npm ci` there after an update.

The paging tests are `paging-employees.spec.ts`, `paging-leave-claims.spec.ts`, `paging-claims.spec.ts` and `paging-recruitment-meetings.spec.ts` in `frontend/e2e/`. `test-copy.sh e2e` runs them with the rest. To try the API on another set of packages, point `API_NODE_MODULES` at their `node_modules` folder.

Browser tests are described in [frontend/e2e/README.md](frontend/e2e/README.md).

## Backups

```bash
bash scripts/backup-db.sh [--verify] [postgres-url]
```

- Dumps the database (pg_dump custom format) to `backups/<db>-<UTC time>.dump` and keeps the newest 14 (`BACKUP_DIR`, `BACKUP_KEEP`).
- The URL is the argument, else `DIRECT_URL`, else `DATABASE_URL`. Use a direct connection, not a pooler. It only reads the source, in read-only sessions.
- pg_dump runs locally if installed, else in a `postgres:<server major>-alpine` container, or inside `BACKUP_CONTAINER` if set. For Supabase set `BACKUP_SCHEMAS=public`.
- `--verify` restores the dump into a throwaway container (removed afterwards) and fails unless it restores cleanly, has the same number of tables, and has matching row counts for organizations, users, employees, leave requests and audit logs.
- Run it with `--verify` at least daily, and copy `backups/` off the server.
- Restore: `createdb <new>`, then `pg_restore --no-owner --no-acl -d <new> <file>.dump`.

## Known issues

- Channel calls connect two people only. The first person to accept takes the call.
- Calls between different networks may fail, because there is no TURN relay server.
- Online payment needs Razorpay keys (see Billing). Without them, a company that wants a paid plan writes to sales and a super admin sets the plan. An upgrade during a paid period isn't prorated. GST invoices need the seller GSTIN set (see Billing); refunds and credit notes aren't built.
- The Email Log stores only subjects, so invitation links and sign-up codes can be read only in the API console while SMTP is off.
- The careers form has no file upload; people share a LinkedIn or portfolio link instead.
- Approving or rejecting a claim and its audit log entry are saved separately. If the audit entry fails, the decision still stands.
- Departments, the org chart and the meeting participant picker still load the whole list. That is fine at about 50 people per company.
- The pending count on the leave approvals list includes requests the viewer can see but not decide, such as ones waiting on another approver.
- Managers can offboard their direct reports through the API, but the menu shows the Offboarding page only to HR and super admins.
- If a company has only one HR or super admin and they have no manager, nobody can score their review.
- A call covers the whole page, so moving to another page during one needs the keyboard or the browser's back button.
- Roster shifts saved before 23 December 2026 on a server set to Indian time are stored one day early.
- The audit page shows and exports the newest 500 events and says so when there are more. Choose shorter dates to get the rest.
- `npm audit --omit=dev` in `backend/` still lists 4 warnings. They come from Prisma's command-line tools and need Prisma 8, which is not a stable release yet.
- One API server on a busy 16 GB laptop serves about 40–60 requests a second. More servers behind a load balancer with Redis work correctly (sign-out, plan changes, limits, live events and jobs all checked), but extra throughput needs extra machines, not extra processes on the same one.

## More

- [CLAUDE.md](CLAUDE.md): working guide and coding standards
- [ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md): architecture, testing and security standards
