import { execFileSync } from "node:child_process";
import { test, expect } from "./fixtures";
import { signInApi } from "./api";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
// Same approach as signup.spec.ts: the sign-up code is only in the test database's email log.
const CONTAINER = process.env.E2E_DB_CONTAINER ?? "hrms-postgres";
const DB = process.env.E2E_DB_NAME ?? "hrms_test_copy";
const PASSWORD = "E2e-Seats#2026";

type Seats = {
  plan: string; limit: number | null; used: number; grace: number; warn: boolean; overLimit: boolean; blocked: boolean;
  remainingBeforeBlock: number | null; trial: { plan: string; trialEndsAt: string; daysLeft: number } | null;
};

function latestCode(email: string): string | null {
  const sql = `select subject from email_logs where event = 'signup.code' and "to" = '${email}' order by "createdAt" desc limit 1`;
  try {
    const out = execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", sql], { encoding: "utf8" }).trim();
    return /^(\d{6}) /.exec(out)?.[1] ?? null;
  } catch {
    return null;
  }
}

test.describe("plan seats and trial", () => {
  test("admins get seats and trial info; employees are refused", async ({ request }) => {
    const admin = await signInApi(request, "SUPER_ADMIN");
    const res = await request.get(`${API}/plan/seats`, { headers: { Authorization: `Bearer ${admin.token}` } });
    expect(res.status()).toBe(200);
    const seats = await res.json() as Seats;
    expect(Object.keys(seats).sort()).toEqual(["blocked", "grace", "limit", "overLimit", "plan", "remainingBeforeBlock", "trial", "used", "warn"]);
    expect(seats.used).toBeGreaterThan(0);
    if (seats.limit === null) expect(seats.blocked).toBe(false);

    const employee = await signInApi(request, "EMPLOYEE");
    const refused = await request.get(`${API}/plan/seats`, { headers: { Authorization: `Bearer ${employee.token}` } });
    expect(refused.status()).toBe(403);
    expect((await request.get(`${API}/plan/seats`)).status()).toBe(401);
  });

  test("a new company sees its Pro Max trial in the banner, the dashboard and the upgrade page", async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!canReadDb(), "Needs the test database container to read the sign-up code");
    const stamp = Date.now();
    const email = `e2e.seats.${stamp}@example.com`;

    await page.goto("/register/company");
    await page.getByLabel(/company name/i).fill(`E2E Seats ${stamp}`);
    await page.getByLabel(/first name/i).fill("Tara");
    await page.getByLabel(/last name/i).fill("Trial");
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password/i).fill(PASSWORD);
    await page.getByRole("button", { name: /continue/i }).click();

    let code: string | null = null;
    await expect.poll(() => (code = latestCode(email)), { timeout: 15_000 }).not.toBeNull();
    await page.getByLabel(/verification code/i).fill(code as unknown as string);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

    const banner = page.getByTestId("trial-banner");
    await expect(banner).toContainText(/Pro Max trial — (1[0-4]|[1-9]) days? left/);
    await expect(banner.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/upgrade");

    const card = page.getByTestId("seats-card");
    await expect(card).toContainText("Pro Max plan (trial)");
    await expect(card).toContainText("/ unlimited");

    await page.goto("/upgrade");
    const status = page.getByTestId("plan-status");
    await expect(status).toContainText("Pro Max");
    await expect(status).toContainText("Free trial");
    await expect(page.getByRole("button", { name: "Keep Pro Max" })).toBeEnabled();
  });
});

function canReadDb() {
  try {
    execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", "select 1"], { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
}
