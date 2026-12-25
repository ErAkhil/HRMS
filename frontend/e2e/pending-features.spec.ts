import { test, expect, storageFor, watchProblems } from "./fixtures";

test.describe("settings preferences persistence", () => {
  test.use({ storageState: storageFor("EMPLOYEE") });

  test("saves notification and privacy settings across reload and links to profile", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/settings");

    const overdue = page.getByLabel(/overdue tasks/i);
    const prevOverdue = await overdue.isChecked();
    await overdue.setChecked(!prevOverdue);
    await expect(page.getByText(/notification preference saved/i)).toBeVisible({ timeout: 15_000 });

    const directory = page.getByLabel(/show my profile in company directory/i);
    const prevDirectory = await directory.isChecked();
    await directory.setChecked(!prevDirectory);
    await expect(page.getByText(/privacy preference saved/i)).toBeVisible({ timeout: 15_000 });

    await page.reload();
    await expect(page.getByLabel(/overdue tasks/i)).toBeChecked({ checked: !prevOverdue });
    await expect(page.getByLabel(/show my profile in company directory/i)).toBeChecked({ checked: !prevDirectory });

    // Restore original settings
    await page.getByLabel(/overdue tasks/i).setChecked(prevOverdue);
    await expect(page.getByText(/notification preference saved/i)).toBeVisible({ timeout: 15_000 });
    await page.getByLabel(/show my profile in company directory/i).setChecked(prevDirectory);
    await expect(page.getByText(/privacy preference saved/i)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("link", { name: /view profile/i }).click();
    await expect(page).toHaveURL(/\/profile/);
    expect(problems).toEqual([]);
  });
});

test.describe("onboarding checklist", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("opens checklist modal and persists task toggle", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/onboarding");

    const viewBtn = page.getByRole("button", { name: /view checklist/i }).first();
    test.skip((await viewBtn.count()) === 0, "No active onboarding records in database");

    await viewBtn.click();
    const firstCheckbox = page.locator('input[type="checkbox"]').first();
    const wasChecked = await firstCheckbox.isChecked();
    await firstCheckbox.setChecked(!wasChecked);
    await expect(page.getByRole("button", { name: /^done$/i })).toBeEnabled({ timeout: 15_000 });
    await page.getByRole("button", { name: /^done$/i }).click();

    await page.reload();
    await page.getByRole("button", { name: /view checklist/i }).first().click();
    await expect(page.locator('input[type="checkbox"]').first()).toBeChecked({ checked: !wasChecked });

    // Restore original state
    await page.locator('input[type="checkbox"]').first().setChecked(wasChecked);
    await expect(page.getByRole("button", { name: /^done$/i })).toBeEnabled({ timeout: 15_000 });
    await page.getByRole("button", { name: /^done$/i }).click();
    expect(problems).toEqual([]);
  });
});

test.describe("contact inquiry and upgrade support link", () => {
  test("marketing contact form sends inquiry to backend", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/contact");
    await page.locator('input[name="firstName"]').fill("E2E");
    await page.locator('input[name="lastName"]').fill("Tester");
    await page.locator('input[name="email"]').fill("e2e.contact@example.com");
    await page.locator('input[name="company"]').fill("E2E Org");
    await page.locator('textarea[name="message"]').fill("E2E verification inquiry from Playwright test.");
    const answer = page.waitForResponse((r) => r.url().endsWith("/api/contact") && r.request().method() === "POST");
    await page.getByRole("button", { name: /send message/i }).click();
    // The page alone is no proof: a redirect to the sign-in page once counted as sent.
    const res = await answer;
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    await expect(page.getByRole("heading", { name: /message sent!/i })).toBeVisible({ timeout: 15_000 });
    expect(problems).toEqual([]);
  });

  test("upgrade page support link navigates to contact", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
    const page = await ctx.newPage();
    await page.goto("/upgrade");
    await page.getByRole("link", { name: /contact us/i }).click();
    await expect(page).toHaveURL(/\/contact/);
    await ctx.close();
  });
});
