import type { Page } from "@playwright/test";
import { test, expect, storageFor, watchProblems } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, signInApi, type Person } from "./api";

const MINE = 27;
const MEALS = 9;
const ALL = MINE + 1;
const marker = `ClaimPaging${Date.now()}`;
const LIST = "/payroll/reimbursements";
let claimant: Person;
let other: Person;
let adminToken = "";

const rows = (page: Page) => page.locator("tbody tr");
const pages = (page: Page) => page.getByRole("navigation", { name: "Pages" });
const statCards = (page: Page) => page.locator(".card-p").allTextContents();
const statValue = async (page: Page, label: string) =>
  Number(await page.locator(".card-p").filter({ hasText: label }).locator("p").nth(1).textContent());
/** Opens and closes the submit dialog: proves React has hydrated without deciding anything, so the next click is not lost. */
async function waitForHydration(page: Page) {
  const heading = page.getByRole("heading", { name: /submit reimbursement claim/i });
  await clickToShow(page.getByRole("button", { name: /submit claim/i }).first(), heading);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(heading).toBeHidden();
}

// Next.js may keep the previous page in the DOM, hidden, while it navigates; only the visible main area counts.
const results = (page: Page, n: number) => page.getByRole("main").getByText(`${n} result${n === 1 ? "" : "s"}`, { exact: true });

test.describe.configure({ mode: "serial" });
test.use({ storageState: storageFor("SUPER_ADMIN") });

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  adminToken = (await signInApi(request, "SUPER_ADMIN")).token;
  claimant = await createPerson(request, "ClaimPg");
  other = await createPerson(request, "ClaimOther");
  // New people start today, and a claim may not be dated before the start date.
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const submit = (who: Person, n: number, category: string) => callApi(request, who.token, "POST", "/reimbursements", {
    category, amount: 100 + n, date, description: `${marker} claim ${String(n).padStart(2, "0")}`,
  });
  for (let n = 1; n <= MINE; n++) await submit(claimant, n, n <= MEALS ? "MEALS" : "TRAVEL");
  await submit(other, ALL, "TRAVEL");
});

test.afterAll(async ({ request }) => {
  test.setTimeout(120_000);
  if (adminToken) {
    const left = await callApi<{ items: { id: string }[] }>(request, adminToken, "GET", `/reimbursements?search=${marker}&status=PENDING&pageSize=100`);
    for (const { id } of left.items) await callApi(request, adminToken, "PATCH", `/reimbursements/${id}/reject`);
  }
  for (const person of [claimant, other]) {
    if (person) await callApi(request, adminToken, "PATCH", `/employees/${person.id}/deactivate`);
  }
});

test("pages through a search, and the totals never come from the page shown", async ({ page }) => {
  const problems = watchProblems(page);
  const search = page.getByRole("searchbox", { name: "Search claims" });
  await page.goto(LIST);
  await expect(search).toBeVisible();
  const totals = await statCards(page);

  await search.fill(marker);
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`search=${marker}`));
  await expect(results(page, ALL)).toBeVisible();
  await expect(rows(page)).toHaveCount(25);
  await expect(pages(page).getByText(`1–25 of ${ALL}`)).toBeVisible();
  await expect(pages(page).getByText("Page 1 of 2")).toBeVisible();
  const first = await rows(page).allTextContents();
  expect(await statCards(page)).toEqual(totals);

  await pages(page).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(rows(page)).toHaveCount(ALL - 25);
  expect(new Set([...first, ...await rows(page).allTextContents()]).size).toBe(ALL);
  expect(await statCards(page)).toEqual(totals);

  await pages(page).getByRole("link", { name: "Previous" }).click();
  await expect(page).not.toHaveURL(/page=/);
  await expect(rows(page)).toHaveCount(25);
  expect(problems).toEqual([]);
});

test("a filter goes to the API, lands on page 1 and stays in the address", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto(`${LIST}?search=${marker}&page=2`);
  await expect(rows(page)).toHaveCount(ALL - 25);
  const totals = await statCards(page);

  const status = page.getByRole("combobox", { name: "Status" });
  await expect(async () => {
    await status.selectOption("PENDING");
    await expect(page).toHaveURL(/status=PENDING/, { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page).not.toHaveURL(/page=/);
  await expect(results(page, ALL)).toBeVisible();
  await expect(rows(page).filter({ hasNotText: "PENDING" })).toHaveCount(0);

  await page.getByRole("combobox", { name: "Category" }).selectOption("MEALS");
  await expect(page).toHaveURL(/category=MEALS/);
  await expect(page).toHaveURL(/status=PENDING/);
  await expect(results(page, MEALS)).toBeVisible();
  await expect(rows(page)).toHaveCount(MEALS);
  await expect(rows(page).filter({ hasNotText: "Meals" })).toHaveCount(0);
  await expect(pages(page)).toHaveCount(0);
  expect(await statCards(page)).toEqual(totals);

  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Search claims" })).toHaveValue(marker);
  await expect(page.getByRole("combobox", { name: "Category" })).toHaveValue("MEALS");
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("PENDING");
  expect(problems).toEqual([]);
});

test("a page past the end goes to the last page, and unknown filters mean all", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto(`${LIST}?search=${marker}&page=9999`);
  await expect(page).toHaveURL(/page=2/);
  await expect(page).toHaveURL(new RegExp(`search=${marker}`));
  await expect(rows(page)).toHaveCount(ALL - 25);

  await page.goto(`${LIST}?search=${marker}&category=MEALS&page=5`);
  await expect(page).not.toHaveURL(/page=/);
  await expect(page).toHaveURL(/category=MEALS/);
  await expect(rows(page)).toHaveCount(MEALS);

  await page.goto(`${LIST}?search=${marker}&status=BOGUS&category=x`);
  await expect(results(page, ALL)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Category" })).toHaveValue("");
  expect(problems).toEqual([]);
});

test("approving from the pending list drops the row and the count, and an emptied last page moves back", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto(`${LIST}?search=${marker}&status=PENDING&page=2`);
  await expect(rows(page)).toHaveCount(ALL - 25);
  let pending = await statValue(page, "Pending Claims");
  await waitForHydration(page);

  for (let left = ALL - 25; left > 1; left--) {
    await rows(page).first().getByRole("button", { name: "Approve" }).click();
    await expect(rows(page)).toHaveCount(left - 1);
    await expect(results(page, 25 + left - 1)).toBeVisible();
    await expect.poll(() => statValue(page, "Pending Claims")).toBe(pending - 1);
    pending -= 1;
  }

  await rows(page).first().getByRole("button", { name: "Approve" }).click();
  await expect(page).not.toHaveURL(/page=/);
  await expect(page).toHaveURL(/status=PENDING/);
  await expect(page).toHaveURL(new RegExp(`search=${marker}`));
  await expect(results(page, 25)).toBeVisible();
  await expect(rows(page)).toHaveCount(25);
  await expect.poll(() => statValue(page, "Pending Claims")).toBe(pending - 1);
  expect(problems).toEqual([]);
});

test("an employee sees only their own claims and cannot decide any", async ({ browser }) => {
  const page = await pageAs(browser, claimant);
  const problems = watchProblems(page);
  await page.goto(`${LIST}?search=${marker}`);
  await expect(results(page, MINE)).toBeVisible();
  await expect(rows(page)).toHaveCount(25);
  await expect(rows(page).filter({ hasNotText: claimant.name })).toHaveCount(0);
  await expect(page.getByText(other.name)).toHaveCount(0);
  // Their own pending claims offer Edit and Withdraw, never a decision.
  await expect(page.getByRole("button", { name: "Withdraw" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Reject" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  expect(await statValue(page, "Total Claims")).toBe(MINE);
  expect(problems).toEqual([]);
  await page.context().close();
});

test("a claim submitted from page 2 shows at the top of page 1", async ({ browser }) => {
  const page = await pageAs(browser, claimant);
  const problems = watchProblems(page);
  const description = `${marker} submitted from page 2`;
  await page.goto(`${LIST}?search=${marker}&page=2`);
  await expect(rows(page)).toHaveCount(MINE - 25);
  const total = await statValue(page, "Total Claims");

  const heading = page.getByRole("heading", { name: /submit reimbursement claim/i });
  await clickToShow(page.getByRole("button", { name: /submit claim/i }).first(), heading);
  await page.getByPlaceholder("Enter amount").fill("321");
  await page.locator('input[type="date"]').last().fill(new Date().toLocaleDateString("en-CA"));
  await page.getByPlaceholder(/describe the expense/i).fill(description);
  await page.getByRole("button", { name: /^submit claim$/i }).last().click();

  await expect(heading).toBeHidden();
  await expect(page).not.toHaveURL(/page=/);
  await expect(page).toHaveURL(new RegExp(`search=${marker}`));
  await expect(rows(page).first()).toContainText(description);
  await expect(results(page, MINE + 1)).toBeVisible();
  await expect.poll(() => statValue(page, "Total Claims")).toBe(total + 1);
  expect(problems).toEqual([]);
  await page.context().close();
});
