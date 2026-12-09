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
| `E2E_SUPER_ADMIN_EMAIL` | `admin@Monja.com` |
| `E2E_MANAGER_EMAIL` | `james.williams@Monja.com` |
| `E2E_EMPLOYEE_EMAIL` | `sarah.mitchell@Monja.com` |
| `E2E_PASSWORD` | `password123` |

Defaults match `backend/prisma/seed.ts`.

## Notes

- Runs with one worker: the backend throttles logins (10/min) and traffic (120/min) per IP.
- `flows.spec.ts` creates real records tagged `E2E …` (leave requests, claims). Run it against a dev/test database only.
- `e2e/.auth/` holds live session cookies and is git-ignored.
