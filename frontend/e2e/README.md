# End-to-end tests (Playwright)

Browser tests that drive the real app: every page × role, auth and role boundaries,
cross-role business flows, and mobile layout.

## Run

1. Start the backend (`backend/`: `npm run start:dev`) and frontend (`frontend/`: `npm run dev`).
2. From `frontend/`:

```bash
npx playwright install chromium     # first time only
npx playwright test                 # everything
npx playwright test e2e/flows.spec.ts
npx playwright show-report e2e/.report
```

## Configuration (env vars)

| Var | Default |
|---|---|
| `E2E_BASE_URL` | `http://localhost:3000` |
| `E2E_API_URL` | `http://localhost:3001/api/v1` |
| `E2E_SUPER_ADMIN_EMAIL` | `admin@Monja.com` |
| `E2E_MANAGER_EMAIL` | `james.williams@Monja.com` |
| `E2E_EMPLOYEE_EMAIL` | `sarah.mitchell@Monja.com` |
| `E2E_PASSWORD` | `password123` |

Defaults match `backend/prisma/seed.ts`. The local database now holds the five-company data instead, so restore the test copy from a backup made with `seed.ts` data: `TEST_COPY_DUMP=<file>.dump bash scripts/test-copy.sh up --web`.

## Notes

- Runs with one worker: the backend throttles logins (10/min) and traffic (120/min) per IP.
- `flows.spec.ts` creates real records tagged `E2E …` (leave requests, claims). `password.spec.ts` creates employees through `E2E_API_URL`. Run them against a dev/test database only, and when you change `E2E_BASE_URL`, change `E2E_API_URL` to match.
- Easiest way to run everything safely: `bash scripts/test-copy.sh up --web`, then `e2e`, then `down` (from the repo root). It uses a throwaway copy of the local database; run `up --web` again after changing a spec.
- `new-features.spec.ts` covers separate companies, owner protection, jobs, review scoring, exit checklists, private channels, message history, clocking in after an absence and the AI input (no questions sent). Its helpers in `api.ts` create new `E2E …` people through the API.
- `calls.spec.ts` makes real calls between browsers with a fake camera and microphone. `dialogs.spec.ts` checks the shared pop-up form.
- `e2e/.auth/` holds live session cookies and is git-ignored.
