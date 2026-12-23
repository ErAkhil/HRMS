import { test, expect, storageFor, watchProblems } from "./fixtures";
import { callApi, createPerson, pageAs, signInApi, type Person } from "./api";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";

type LeavePage = { items: { id: string; status: string }[]; total: number; page: number; pageSize: number; pending: number };

test.describe("leave paging", () => {
  const REQUESTS = 27;
  const marker = `LeavePaging${Date.now()}`;
  const ids: string[] = [];
  let person: Person;
  let adminToken = "";

  test.describe.configure({ mode: "serial" });
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test.beforeAll(async ({ request }) => {
    test.setTimeout(180_000);
    person = await createPerson(request, "LeavePg");
    adminToken = (await signInApi(request, "SUPER_ADMIN")).token;
    // One working day each; a day that is a holiday or otherwise refused is skipped, not a failure.
    for (let offset = 2; ids.length < REQUESTS && offset < 58; offset++) {
      const day = new Date(Date.now() + offset * 86_400_000);
      if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
      const date = day.toISOString().slice(0, 10);
      const res = await request.post(`${API}/leave/requests`, {
        headers: { Authorization: `Bearer ${person.token}` },
        data: { leaveType: "UNPAID", startDate: date, endDate: date, reason: `${marker} day ${ids.length + 1}` },
      });
      if (res.ok()) ids.push(((await res.json()) as { id: string }).id);
    }
    expect(ids).toHaveLength(REQUESTS);
  });

  test.afterAll(async ({ request }) => {
    test.setTimeout(120_000);
    for (const id of ids) await request.patch(`${API}/leave/requests/${id}/cancel`, { headers: { Authorization: `Bearer ${person.token}` } });
    if (person) await callApi(request, adminToken, "PATCH", `/employees/${person.id}/deactivate`);
  });

  test("the API pages and counts, and keeps each request to the people who may see it", async ({ request }) => {
    const get = (token: string, query: string) => callApi<LeavePage>(request, token, "GET", `/leave/requests?${query}`);

    const mine = await get(person.token, "scope=mine&view=open");
    expect(mine).toMatchObject({ total: REQUESTS, page: 1, pageSize: 25, pending: REQUESTS });
    expect(mine.items).toHaveLength(25);
    const second = await get(person.token, "scope=mine&view=open&page=2");
    expect(second.items).toHaveLength(REQUESTS - 25);
    expect(new Set([...mine.items, ...second.items].map((r) => r.id)).size).toBe(REQUESTS);
    expect((await get(person.token, "scope=mine&view=history")).total).toBe(0);
    expect((await get(person.token, "scope=approvals")).total).toBe(0);

    const queue = await get(adminToken, `scope=approvals&status=PENDING&search=${marker}`);
    expect(queue.total).toBe(REQUESTS);
    expect((await get(adminToken, `scope=approvals&status=PENDING&leaveType=SICK&search=${marker}`)).total).toBe(0);

    // Neither of these manages the new person, so the queue must not show them a single request.
    for (const role of ["MANAGER", "EMPLOYEE"] as const) {
      const { token } = await signInApi(request, role);
      expect((await get(token, `scope=approvals&search=${marker}`)).total, role).toBe(0);
      expect((await get(token, `search=${marker}`)).total, role).toBe(0);
    }
  });

  test("my leave pages through open requests, and the badge counts all of them", async ({ browser }) => {
    const page = await pageAs(browser, person);
    const problems = watchProblems(page);
    const rows = page.locator("tbody tr");
    await page.goto("/leave");
    await expect(page.getByRole("button", { name: new RegExp(`^My Requests\\s*${REQUESTS}$`) })).toBeVisible();
    await expect(rows).toHaveCount(25);
    const pages = page.getByRole("navigation", { name: "Pages" });
    await expect(pages.getByText(`1–25 of ${REQUESTS}`)).toBeVisible();

    await pages.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(rows).toHaveCount(REQUESTS - 25);

    // A click before React hydrates is lost, so retry until the address changes.
    const history = page.getByRole("button", { name: /^history$/i });
    await expect(async () => {
      if (!/tab=history/.test(page.url())) await history.click({ timeout: 2000 });
      await expect(page).toHaveURL(/tab=history/, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/page=/);
    await expect(page.getByText("No leave history yet")).toBeVisible();

    await page.goto("/leave?page=99");
    await expect(page).toHaveURL(/page=2/);
    await expect(rows).toHaveCount(REQUESTS - 25);
    expect(problems).toEqual([]);
    await page.context().close();
  });

  test("a cancelled request moves to history and leaves the count", async ({ browser, request }) => {
    await callApi(request, person.token, "PATCH", `/leave/requests/${ids[0]}/cancel`);
    const page = await pageAs(browser, person);
    await page.goto("/leave?tab=history");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(`^My Requests\\s*${REQUESTS - 1}$`) })).toBeVisible();
    await page.context().close();
  });

  test("the approvals queue pages through a search and keeps its filters in the address", async ({ page }) => {
    const problems = watchProblems(page);
    const open = REQUESTS - 1;
    const cards = page.getByText(person.name, { exact: true });
    const search = page.getByRole("searchbox", { name: "Search requests" });
    await page.goto("/leave/approvals");
    await search.fill(marker);
    await search.press("Enter");
    await expect(page).toHaveURL(new RegExp(`search=${marker}`));
    await expect(cards).toHaveCount(25);

    const pages = page.getByRole("navigation", { name: "Pages" });
    await expect(pages.getByText(`1–25 of ${open}`)).toBeVisible();
    await pages.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(cards).toHaveCount(open - 25);

    const leaveType = page.getByRole("combobox", { name: "Leave type" });
    await expect(async () => {
      if (!/type=SICK/.test(page.url())) await leaveType.selectOption("SICK", { timeout: 2000 });
      await expect(page).toHaveURL(/type=SICK/, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/page=/);
    await expect(page.getByText("No pending requests match your filters")).toBeVisible();

    await page.goto(`/leave/approvals?search=${marker}&type=UNPAID&page=99`);
    await expect(page).toHaveURL(/page=2/);
    await expect(cards).toHaveCount(open - 25);
    expect(problems).toEqual([]);
  });
});
