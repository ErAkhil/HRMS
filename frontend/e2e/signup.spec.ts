import { execFileSync } from "node:child_process";
import { test, expect } from "./fixtures";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
// Sign-up emails belong to no company, so no API lists them; the test reads the email log in the test database.
const CONTAINER = process.env.E2E_DB_CONTAINER ?? "hrms-postgres";
const DB = process.env.E2E_DB_NAME ?? "hrms_test_copy";
const PASSWORD = "E2e-Signup#2026";

function latestCode(email: string): string | null {
  const sql = `select subject from email_logs where event = 'signup.code' and "to" = '${email}' order by "createdAt" desc limit 1`;
  const out = execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", sql], { encoding: "utf8" }).trim();
  return /^(\d{6}) /.exec(out)?.[1] ?? null;
}

async function codeFor(email: string) {
  let code: string | null = null;
  await expect.poll(() => (code = latestCode(email)), { timeout: 15_000 }).not.toBeNull();
  return code as unknown as string;
}

test.describe("company sign-up with email verification", () => {
  test("the old unverified registration endpoint is gone", async ({ request }) => {
    const res = await request.post(`${API}/auth/register-org`, {
      data: { orgName: "E2E Bypass", email: `e2e.bypass.${Date.now()}@example.com`, password: PASSWORD, firstName: "E", lastName: "B" },
    });
    expect(res.status()).toBe(410);
  });

  test("details, emailed code, then the new admin lands on the dashboard with a General department", async ({ page }) => {
    const stamp = Date.now();
    const email = `e2e.signup.${stamp}@example.com`;
    const company = `E2E Signup ${stamp}`;

    await page.goto("/register/company");
    await page.getByLabel(/company name/i).fill(company);
    await page.getByLabel(/first name/i).fill("Erin");
    await page.getByLabel(/last name/i).fill("Signup");
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password/i).fill(PASSWORD);
    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.getByText(`Enter the 6-digit code we emailed to`)).toBeVisible();
    await expect(page.getByText(email).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /resend code in \d+s/i })).toBeDisabled();

    const code = await codeFor(email);
    const wrong = code === "123456" ? "654321" : "123456";
    await page.getByLabel(/verification code/i).fill(wrong);
    await expect(page.getByRole("alert").filter({ hasText: /attempts left/i })).toBeVisible();

    await page.getByLabel(/verification code/i).fill(code);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

    await page.goto("/employees/departments");
    await expect(page.getByText("General", { exact: true }).first()).toBeVisible();
  });

  test("an address that already has an account gets the same answer and no code", async ({ page }) => {
    const email = (process.env.E2E_EMPLOYEE_EMAIL ?? "sarah.mitchell@Monja.com").toLowerCase();
    await page.goto("/register/company");
    await page.getByLabel(/company name/i).fill("E2E Taken");
    await page.getByLabel(/first name/i).fill("Erin");
    await page.getByLabel(/last name/i).fill("Taken");
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password/i).fill(PASSWORD);
    await page.getByRole("button", { name: /continue/i }).click();
    await expect(page.getByText(`Enter the 6-digit code we emailed to`)).toBeVisible();
    expect(latestCode(email)).toBeNull();
  });
});
