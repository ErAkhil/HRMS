import { test, expect, storageFor, watchProblems } from "./fixtures";

// Business flows driven through the real UI across two roles.
// Records are tagged "E2E" so a cleanup script can remove them afterwards.

const isoInDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** First Mon–Fri at least n days out: weekend-only leave has no working days and is rejected. */
const weekdayInDays = (n: number) => {
  for (let k = n; ; k++) {
    const w = new Date(`${isoInDays(k)}T00:00:00Z`).getUTCDay();
    if (w >= 1 && w <= 5) return k;
  }
};

/** Innermost element that contains `text` and also a button named `button`. */
function rowWith(page: import("@playwright/test").Page, text: string, button: RegExp) {
  return page
    .locator("div, tr")
    .filter({ has: page.getByText(text, { exact: false }) })
    .filter({ has: page.getByRole("button", { name: button }) })
    .last();
}

test("leave form previews working days and supports half days", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
  const page = await ctx.newPage();
  await page.goto("/leave");
  await page.getByRole("button", { name: /apply leave/i }).click();
  const dialog = page.getByRole("dialog", { name: /apply for leave/i });
  await dialog.locator("select").first().selectOption("ANNUAL");
  const day = isoInDays(weekdayInDays(10));
  await dialog.locator('input[type="date"]').nth(0).fill(day);
  await dialog.locator('input[type="date"]').nth(1).fill(day);
  await expect(dialog.getByRole("status")).toContainText(/^1 day/);
  await dialog.getByLabel(/half day/i).check();
  await expect(dialog.locator('input[type="date"]')).toHaveCount(1);
  await expect(dialog.getByRole("status")).toContainText(/0\.5 day/);
  await dialog.getByRole("button", { name: /^cancel$/i }).click();
  await ctx.close();
});

test.describe.serial("leave: employee applies -> manager approves -> employee sees result", () => {
  const reason = `E2E UI leave ${Date.now()}`;
  // Inside the default 60-day booking window; random so reruns don't collide with earlier requests.
  const offset = weekdayInDays(5 + Math.floor(Math.random() * 45));

  test("employee applies for leave", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
    const page = await ctx.newPage();
    const problems = watchProblems(page);
    await page.goto("/leave");
    await page.getByRole("button", { name: /apply leave/i }).click();
    await expect(page.getByRole("heading", { name: /apply for leave/i })).toBeVisible();
    await page.locator("select").first().selectOption("CASUAL");
    const dates = page.locator('input[type="date"]');
    await dates.nth(0).fill(isoInDays(offset));
    await dates.nth(1).fill(isoInDays(offset));
    await page.getByPlaceholder(/reason for leave/i).fill(reason);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("heading", { name: /apply for leave/i })).toBeHidden({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByText(/pending/i).first()).toBeVisible();
    expect(problems).toEqual([]);
    await ctx.close();
  });

  test("manager approves it from the approvals queue", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("MANAGER") });
    const page = await ctx.newPage();
    await page.goto("/leave/approvals");
    const row = rowWith(page, reason, /^approve$/i);
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /^approve$/i }).click();
    await expect(page.getByText(/leave approved successfully/i)).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByText(reason)).toHaveCount(0); // left the pending queue
    await ctx.close();
  });

  test("employee sees the request as approved", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
    const page = await ctx.newPage();
    await page.goto("/leave");
    await page.getByRole("button", { name: /^history$/i }).click();
    await expect(page.getByText(/^approved$/i).first()).toBeVisible();
    await ctx.close();
  });
});

test.describe.serial("reimbursement: employee submits -> admin approves", () => {
  const description = `E2E UI claim ${Date.now()}`;

  test("employee submits a claim with validation", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
    const page = await ctx.newPage();
    const problems = watchProblems(page);
    await page.goto("/payroll/reimbursements");
    await page.getByRole("button", { name: /submit claim/i }).first().click();
    // submitting empty must not create anything
    await page.getByRole("button", { name: /^submit claim$/i }).last().click();
    await expect(page.getByRole("heading", { name: /submit reimbursement claim/i })).toBeVisible();
    await page.getByPlaceholder("Enter amount").fill("789");
    await page.locator('input[type="date"]').last().fill(isoInDays(-1));
    await page.getByPlaceholder(/describe the expense/i).fill(description);
    await page.getByRole("button", { name: /^submit claim$/i }).last().click();
    await expect(page.getByText(description)).toBeVisible({ timeout: 20_000 });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  test("admin approves the claim and status updates", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const page = await ctx.newPage();
    await page.goto("/payroll/reimbursements");
    const row = page.locator("tr").filter({ hasText: description });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /^approve$/i }).click();
    await expect(row.getByText(/approved/i)).toBeVisible({ timeout: 20_000 });
    await ctx.close();
  });
});

test.describe("global search", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });
  test("finds an employee by name", async ({ page }) => {
    await page.goto("/dashboard");
    const box = page.locator("header input").first();
    await box.click();
    await box.fill("Sarah");
    await expect(page.getByText(/sarah/i).nth(1)).toBeVisible({ timeout: 20_000 });
  });
});
