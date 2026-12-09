import { test, expect, ACCOUNTS, loginViaUi, storageFor } from "./fixtures";

test.describe("authentication", () => {
  test("wrong password shows an error and stays on login", async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.EMPLOYEE.email, "definitely-wrong");
    await expect(page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("empty submit is blocked by validation", async ({ page }) => {
    await page.goto("/login");
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("protected page redirects anonymous users to login with callback", async ({ page }) => {
    await page.goto("/leave");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login then logout ends the session", async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.EMPLOYEE.email, ACCOUNTS.EMPLOYEE.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
    // user menu lives in the header; open it and sign out
    await page.locator("header").getByRole("button").last().click();
    await page.getByRole("link", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("forgot password explains the admin reset flow and never fakes an email", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByText(/HR administrator/i)).toBeVisible();
    await expect(page.getByText(/check your email|we've sent/i)).toHaveCount(0);
    await page.getByRole("link", { name: /back to sign in/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("role boundaries in the UI", () => {
  test.use({ storageState: storageFor("EMPLOYEE") });
  for (const route of ["/admin/users", "/admin/organizations", "/admin/security", "/admin/audit", "/pages/settings", "/payroll", "/dashboard/hr"]) {
    test(`employee cannot use ${route}`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle").catch(() => {});
      const landed = new URL(page.url()).pathname;
      const body = await page.locator("body").innerText();
      const blocked = landed !== route || /forbidden|not authori[sz]ed|access denied|permission/i.test(body);
      expect(blocked, `employee can open ${route}`).toBe(true);
    });
  }
});
