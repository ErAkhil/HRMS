import { test, expect, storageFor, watchProblems } from "./fixtures";

// Business flows driven through the real UI across two roles.
// Records are tagged "E2E" so a cleanup script can remove them afterwards.

const isoInDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Innermost element that contains `text` and also a button named `button`. */
function rowWith(page: import("@playwright/test").Page, text: string, button: RegExp) {
  return page
    .locator("div, tr")
    .filter({ has: page.getByText(text, { exact: false }) })
    .filter({ has: page.getByRole("button", { name: button }) })
    .last();
}

test.describe.serial("leave: employee applies -> manager approves -> employee sees result", () => {
  const reason = `E2E UI leave ${Date.now()}`;
  const offset = 80 + Math.floor(Math.random() * 60);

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
