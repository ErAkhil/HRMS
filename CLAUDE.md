# Monja HRMS — Working Guide and Coding Standards

## Working Here

### Workflow

1. Read the affected service, its controller, and every web page that calls it before editing. Search `frontend/src/lib/actions/` for the endpoint path.
2. Fix the rule in the backend first, then hide or relabel what the web app shows.
3. Add a unit test for the rule, then prove it over HTTP with the wrong role, the wrong company and the wrong plan. Reading the code is not proof.
4. Run the checks below, update [README.md](README.md) (rules, payroll, known issues), and report what was and wasn't tested.
5. Don't commit, push, or change Supabase or real data unless asked.

### Always work with agents

The owner wants full-pace work, so use agents by default without asking. Run as many at once as there are separate pieces of work: at least 3 plus the main session, and more when free memory allows. Skip agents only for a question or a small edit.

- Never leave an agent idle. When one finishes, review its work and give it the next open task straight away, until nothing is left.
- Split by folder so no two workers edit the same file. List the files each agent may edit.
- Tell each agent the problem, what is already known, the limits below, and what to report.
- The main session keeps working on its own part, reviews every diff, and runs the full checks.
- The computer has little free memory. Agents run only their own specs, and only one worker at a time uses the test copy or runs a build.
- Agents don't commit, install packages, touch real databases, stop the dev servers, or edit this file.

### Test on a copy, never on real data

```bash
bash scripts/test-copy.sh up          # copy of the local database, API on 3101
bash scripts/test-copy.sh up --web    # also a production web build on 3100
bash scripts/test-copy.sh e2e         # all browser tests, about 11 minutes: run in the background
bash scripts/test-copy.sh down        # always finish with this
```

Every account in the copy uses `password123`. Logs are in `.test-copy/`. Run HTTP checks that change data after the browser tests, or run `up` again first.

### Checks

| Where | Run | Expect |
|---|---|---|
| `backend/` | `npm run typecheck`, `npm run lint`, `npm test` | 0 errors; lint warnings are old |
| `backend/` | `npx jest --runInBand src/<folder>` | Quick check while working |
| `frontend/` | `npm run typecheck`, `npm run lint` | 0 errors; about 206 old warnings |

### Environment

- Dev servers: web on 3000, API on 3001 (`node dist/src/main`, so it needs `npm run build` and a restart to pick up changes). Don't stop them, and don't install packages while they run: Windows locks the files.
- After a pull or package change, `npm ci` and `npx prisma db push` are needed with the servers stopped. The database copy gets schema changes by itself.
- Local database: Docker container `hrms-postgres`, port 5433, database `hrms`. It holds the five-company data (see Demo Credentials). Query it with `docker exec hrms-postgres psql -U postgres -d hrms -c "..."`.
- Supabase is a separate hosted database (`backend/.env.supabase`). Its schema matched the local one on 23 Dec 2026. Read-only unless told otherwise; after a schema change, push there only with the owner's approval.
- `npm run prisma:seed` deletes all data first.
- Windows with Git Bash: no Python; use Node. Set `MSYS_NO_PATHCONV=1` for docker commands that contain paths, and then give Node paths as `D:/...`, not `/d/...`.

### Lessons from past bugs

- **Same role isn't same reach.** Most access bugs were a correct `@Roles` with no check on whose record it was.
- **Every id in a request can belong to another company.** Look it up with `orgId` before using it.
- **A shared cache needs the user or company in its key.** The AI chat once served one company's payroll totals to another.
- **`orderBy: asc` with `take` returns the oldest rows.** For recent items, order `desc` and reverse.
- **Records that belong together need one transaction**, or a failure leaves half of them behind.
- **The web session goes stale.** Role and plan update only when the token refreshes, so the backend decides.
- **`ABSENT` is often automatic**, set when nobody clocked in. Never deduct pay for it without a decision from the owner.
- **The web server makes every API call from one address.** Never identify a user by IP.
- **Emails are stored in lowercase.** Lowercase before looking one up.
- **Deleting a parent deletes its children.** Deleting a company would have deleted the protected owner account with it.
- **Some tables have `orgId` but no link to the company**, so nothing deletes them with it. Add a new one to `organizations/company-data.ts`; its test fails if you forget.
- **An endpoint that returns nothing sends an empty 200.** The API client once reported those saves as failures, so check what the page says after saving, not only the database.
- **AI models get retired.** Any provider error must fall through to the next one, not only a rate limit.
- **Socket handlers see old React state.** Read refs in them. Accepted calls were silent because of this.
- **Two people can tick a JSON list at once.** Lock the row with `SELECT ... FOR UPDATE` in the transaction.
- **Saving one JSON key can wipe the others.** Merge with the stored value inside that locked transaction (`auth/preferences.logic.ts`).
- **Nest drops its own JSON parser if it finds a middleware named `jsonParser`.** Every sign-in failed because of this. Wrap a route-specific `json()` in your own function (`main.ts`).
- **Anonymous means no link, not a hidden column.** Pulse answers are stored apart from who took part, with only the day, and shown only from 3 answers (`recognition/pulse.service.ts`).
- **A short list must say what it leaves out.** A "top 8" card also returns the total, and the page states it.

---

## Stack
- `frontend/`: Next.js 16 (App Router) · TypeScript · Tailwind CSS · NextAuth v5
- `backend/`: NestJS 11 · Prisma 7 · PostgreSQL · Socket.IO, served under `/api/v1`

The frontend never touches the database. Server actions call the backend through `api` from `@/lib/api-client`.

---

## Color Tokens

Use design tokens, never raw Tailwind color names for brand colors.

| Purpose | Use | Never use |
|---|---|---|
| Primary CTA / brand | `bg-primary-600 hover:bg-primary-700` | `bg-indigo-600` |
| Primary text | `text-primary-600` | `text-indigo-600` |
| Primary border | `border-primary-600` | `border-indigo-600` |
| Focus ring | `focus:ring-primary-500` | `focus:ring-indigo-500` |
| AI accent | `bg-violet-*` / `text-violet-*` | — |
| Success | `bg-emerald-*` / `text-emerald-*` | — |
| Warning | `bg-amber-*` / `text-amber-*` | — |
| Error | `bg-rose-*` / `text-rose-*` | — |
| Info | `bg-sky-*` / `text-sky-*` | — |

`primary` and `indigo` map to the same hex value in Tailwind config, but only `primary` is the semantic token — always use `primary`.

---

## Component Architecture

### Server vs Client split

```
page.tsx           ← async server component, calls server actions directly
└── SomethingClient.tsx  ← "use client", receives data as props
```

- Server components: `async`, no `"use client"`, call server actions directly
- Client components: `"use client"` at top, receive all data as props from parent
- After any mutation: call `router.refresh()` to re-fetch server data

### File size

Keep every file under **300 lines**. If a component grows beyond that, extract sub-components into the same `_components/` folder.

---

## Server Actions (frontend)

All actions live in `frontend/src/lib/actions/`. Check auth first, validate, call the API, then revalidate:

```ts
export async function createTask(data: z.infer<typeof taskSchema>) {
  await requireAuth(); // or requireRole("HR_ADMIN", "MANAGER")
  const parsed = taskSchema.safeParse(data);
  if (!parsed.success) throw new Error("Invalid data");

  const task = await api.post<Task>("/tasks", parsed.data);
  revalidatePath("/tasks");
  return task;
}
```

Never put `requireAuth()` inside a try/catch: it redirects by throwing. These checks are for navigation only; the backend must enforce every rule itself.

---

## Backend Modules

One folder per domain in `backend/src/`: controller, service, `dto/`, and pure rules in `*.logic.ts` with a `*.logic.spec.ts` beside them.

- Guard controllers with `@UseGuards(JwtAuthGuard, RolesGuard)`; add `PlanGuard` and `@MinPlan()` for paid features
- Validate input with class-validator DTOs
- Throw Nest exceptions; `AllExceptionsFilter` turns Prisma errors into safe responses
- Writes that belong together go in one transaction or nested create

### Access rules

- Always scope queries to `orgId: user.orgId`, and check that any id in the request belongs to that org
- `@Roles` only says which role may call an endpoint. Also limit **whose** data it reaches, using the shared helpers:

| Need | Use |
|---|---|
| People this user manages | `manageableEmployees()` in `attendance/attendance-scope.ts` |
| People this user may offboard | `offboardableEmployees()` in `onboarding/offboarding-scope.ts` |
| Leave this user may approve | `approvableBy()` in `leave/leave-scope.ts` |
| Channels this user may see | `visibleChannels()` in `collaboration/channel-access.ts` |
| Leave shown on calendars | `calendarLeaves()` and `shownLeaveType()` in `reports/leave-visibility.logic.ts` |
| Tasks this user may list | `taskListScope()` in `tasks/task-summary.logic.ts` |
| Documents this user may open | `readableDocuments()` in `documents/documents-scope.ts` |
| Timesheets this user may approve | `manageableEmployees()`, never their own (`timesheets/timesheet-approvals.service.ts`) |

- A SUPER_ADMIN manages companies, never another company's people. No role may widen a query past `user.orgId`; the only exceptions are company details and assigning an admin to a company that has none (`organizations/`)
- Only a SUPER_ADMIN may create, promote or deactivate a SUPER_ADMIN
- Anything that adds or reactivates employees checks seats first with `SeatLimitService.assertCanAdd()` (`plan/seat-limit.service.ts`), inside the same transaction
- Anything that deactivates or offboards someone moves their direct reports with `reassignReports()` (`employees/reassign-reports.ts`)
- A new company is created only through `CompanyProvisioner` (`organizations/company-provisioner.service.ts`), for sign-up and super admin create alike, so every company starts with the same admin account, General department, first channel and (on sign-up) trial
- The owner account (`auth/owner-account.ts`) can never be deactivated, demoted, offboarded or deleted. Check `isOwnerAccount()` in anything new that changes accounts, employees or companies
- Never send private channel events with `emitToOrg`
- Plan limits must match the menu in `frontend/src/components/layout/sidebar/data`. Add new paid controllers to `plan/plan-limits.spec.ts`
- Rate limits count per session or account (`common/utils/caller-tracker.ts`); on signed-out endpoints also set the `ip` limit
- The visitor's address comes only from `extractIp()` (`common/utils/extract-ip.ts`): the web server sends `x-client-ip` with `x-internal-key`. A server action or route that calls the API directly must add `clientAddressHeaders()` from `frontend/src/lib/client-address.ts`

### Several servers

The API may run as several copies with one Redis (`REDIS_URL`), and scheduled jobs on a separate worker (`RUN_JOBS`).

- Never keep state in process memory that another server must see: sign-outs, plan changes and limits go through `redis/`, socket events through the Redis adapter. A local cache must be per user or company and use `common/utils/ttl-cache.ts`
- A new scheduled job runs through `JobRunner` (`jobs/job-runner.service.ts`), so only one server runs it
- Everything must still work without `REDIS_URL` on one server

### Lists

A list that grows with the company is paged: extend `PageQueryDto`, use `paging()` from `common/utils/paging.ts`, return `{ items, total, page, pageSize }` plus any counts the page needs.

- Filter, search and sort in the database; `orderBy` ends with `id`
- Totals and badges come from counts, never from the current page; never cut a list silently with `take`
- On the web: page and filters live in the URL (`frontend/src/lib/paging.ts`, `components/ui/pagination.tsx`); a changed filter goes back to page 1; a page past the end redirects to the last. Copy `employees/page.tsx`
- `api.get<T>` trusts its type: when an endpoint's answer changes, update every caller in `frontend/src/lib/actions/` by hand

### Payroll

`Employee.salary` is **annual gross**; label salary fields as annual. A payroll month is worked out only by `statutoryPay()` in `payroll/statutory-pay.logic.ts` (structure, PF, ESI, professional tax, TDS); its rules live in `payroll/statutory/`, and every rate in `payroll/statutory/rules-fy2026.ts` alone, marked for a CA to confirm. Never copy a rate elsewhere: the tax pages and Form 16 (`tax/`) import the engine. `monthlyPay()` is the old flat-rate split, kept for old payslips and seeds.

---

## Image Paths

Always use the full `/images/` prefix:

```tsx
<Image src="/images/user/user-01.png" ... />  // correct
<Image src="/user/user-01.png" ... />          // wrong
```

---

## Shared Utilities

Before adding a new pattern, check if it already exists:

| Need | Use |
|---|---|
| Toast notifications | `useToast()` from `@/hooks/use-toast` + `<Toast />` from `@/components/ui/toast` |
| Stat cards | `StatCard` component |
| Badges | `.badge`, `.badge-success`, `.badge-error`, etc. from globals.css |
| Cards | `.card`, `.card-p`, `.card-hover` utility classes |
| Form errors | Automatic: `<FormValidation />` in the root layout replaces the browser's bubbles with themed messages. Use `required`, `type` and a `<label>`; never write the message in the placeholder |
| Loading on server pages | `.catch(orElse(value))` from `@/lib/or-else`, so redirects still pass |

---

## Prisma / Database

- Inject `PrismaService`; schema: `backend/prisma/schema.prisma`
- Convert `Decimal` fields before returning them: `Number(row.salary)`
- Handle `@db.Date` days with the helpers in `backend/src/leave/leave-dates.ts`, not local `Date` math
- After schema changes, from `backend/`: `npx prisma generate` and `npx prisma db push`

---

## TypeScript

- No `any` types — use proper types or `unknown` with narrowing
- No `as any` casts
- Augment session types in `src/types/next-auth.d.ts`

---

## What NOT to do

- Do not hardcode mock data in page or component files
- Do not skip `requireAuth()` in server actions, or guards on backend controllers
- Do not use `bg-indigo-*` — use `bg-primary-*`
- Do not add `console.log` — remove before committing
- Do not add comments explaining what the code does — only add comments for non-obvious WHY
- Do not create new files when an existing shared component covers the need
- Do not add error handling for scenarios that can't happen — only wrap actual DB/network calls

---

## Demo Credentials

```
URL:      http://localhost:3000
Password: password123 for everyone

SUPER_ADMIN (owner, can never be deactivated): akhil@monja.com   (Monja Technologies)
HR_ADMIN:  jyotika@infosys.com (Infosys), neha.kapoor@unikove.com (Unikove Technologies)
Others:    first.last@<domain> — monja.com, infosys.com, unikove.com, netsmartz.com, ibm.com
```

The local database and Supabase both hold this five-company data (`backend/prisma/seed-companies.ts`) plus `backend/prisma/demo/fill.ts`: about 26 people per company, three more companies (Basic `devika.rathore@saffronleaf.in`, Pro `kunal.malik@vayulogistics.in`, Pro+ `aparna.gokhale@kalpahealth.in`) and three months of data in every feature. Check with `prisma/demo/coverage.ts`. The browser tests and probes expect the older demo data: run them with `TEST_COPY_DUMP=<backup .dump>` so the copy is restored from a backup instead.

## Dev Setup

See [README.md](README.md).
