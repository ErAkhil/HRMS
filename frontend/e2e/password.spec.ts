import { test, expect, ACCOUNTS, loginViaUi } from "./fixtures";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
const NEW_PASSWORD = "E2e-Own#Pass2026";

test.describe("temporary passwords", () => {
  test.describe.configure({ mode: "serial" });

  let email = "";
  let tempPassword = "";

  test.beforeAll(async ({ request }) => {
    const admin = ACCOUNTS.SUPER_ADMIN;
    const login = await request.post(`${API}/auth/login`, { data: { email: admin.email, password: admin.password } });
    expect(login.ok()).toBe(true);
    const { accessToken } = await login.json() as { accessToken: string };

    const domain = admin.email.split("@")[1].toLowerCase();
    email = `e2e.pwchange.${Date.now()}@${domain}`;
    const created = await request.post(`${API}/employees`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { firstName: "Temp", lastName: "Password", email, title: "QA", startDate: new Date().toISOString().slice(0, 10), salary: 1000 },
    });
    expect(created.ok()).toBe(true);
    tempPassword = (await created.json() as { tempPassword: string }).tempPassword;
  });

  test("a new employee must replace the temporary password before using the app", async ({ page }) => {
    await loginViaUi(page, email, tempPassword);
    await expect(page).toHaveURL(/\/change-password/);

    await page.goto("/leave");
    await expect(page).toHaveURL(/\/change-password/);

    await page.getByLabel(/temporary password/i).fill(tempPassword);
    await page.getByLabel(/^new password/i).fill(NEW_PASSWORD);
    await page.getByLabel(/confirm new password/i).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: /save and continue/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/leave");
    await expect(page).toHaveURL(/\/leave/);
  });

  test("the new password works and the temporary one no longer does", async ({ page }) => {
    await loginViaUi(page, email, tempPassword);
    await expect(page).toHaveURL(/\/login/);
    await loginViaUi(page, email, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
