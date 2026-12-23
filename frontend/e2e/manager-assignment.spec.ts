import type { APIRequestContext, Page } from "@playwright/test";
import { ACCOUNTS, test, expect, watchProblems } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, type Person } from "./api";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
// Must match the password createPerson() sets in api.ts, which pageAs() signs in with.
const PASSWORD = "E2e-Own#Pass2026";

const marker = `Mgr${Date.now()}`;
let hr: Person;
let manager: Person;
let report: Person;
const leaveIds: string[] = [];

/** Someone the HR admin hires into their own company, with a password of their own. */
async function hire(request: APIRequestContext, label: string, role: "MANAGER" | "EMPLOYEE"): Promise<Person> {
  const lastName = `${label}${marker}`;
  const email = `e2e.${lastName.toLowerCase()}@${ACCOUNTS.SUPER_ADMIN.email.split("@")[1].toLowerCase()}`;
  const created = await callApi<{ id: string; tempPassword: string }>(request, hr.token, "POST", "/employees", {
    firstName: "E2E", lastName, email, title: "QA", startDate: new Date().toISOString().slice(0, 10), salary: 1000, role,
  });
  const login = await callApi<{ accessToken: string }>(request, null, "POST", "/auth/login", { email, password: created.tempPassword });
  const changed = await callApi<{ accessToken: string }>(request, login.accessToken, "POST", "/auth/change-password", {
    currentPassword: created.tempPassword, newPassword: PASSWORD,
  });
  return { id: created.id, name: `E2E ${lastName}`, email, token: changed.accessToken };
}

/** HR opens a profile, picks a "Reports to" person in the edit dialog and saves. */
async function setManagerInUi(page: Page, employee: Person, boss: Person) {
  await page.goto(`/employees/profile?id=${employee.id}`);
  const picker = page.getByRole("searchbox", { name: /reports to/i });
  await clickToShow(page.getByRole("button", { name: "Edit Profile" }), picker);
  await picker.fill(boss.name);
  await page.getByRole("button", { name: new RegExp(boss.name) }).click();
  await expect(page.getByText(boss.name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save Changes" }).click();
  return picker;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  test.setTimeout(120_000);
  hr = await createPerson(request, "MgrHr", "HR_ADMIN");
  manager = await hire(request, "Boss", "MANAGER");
  report = await hire(request, "Report", "EMPLOYEE");
});

test.afterAll(async ({ request }) => {
  test.setTimeout(60_000);
  for (const id of leaveIds) await request.patch(`${API}/leave/requests/${id}/cancel`, { headers: { Authorization: `Bearer ${report.token}` } });
  for (const person of [report, manager]) if (person) await callApi(request, hr.token, "PATCH", `/employees/${person.id}/deactivate`);
  if (hr) {
    const admin = await callApi<{ accessToken: string }>(request, null, "POST", "/auth/login", ACCOUNTS.SUPER_ADMIN);
    await callApi(request, admin.accessToken, "PATCH", `/employees/${hr.id}/deactivate`);
  }
});

test("HR picks a manager on the profile and the profile shows it", async ({ browser }) => {
  const page = await pageAs(browser, hr);
  const problems = watchProblems(page);
  const picker = await setManagerInUi(page, report, manager);
  await expect(picker).toBeHidden({ timeout: 20_000 });
  const reportsTo = page.locator("p", { hasText: `Reports to ${manager.name}` });
  await expect(reportsTo).toHaveCount(1);
  await expect(reportsTo).toBeVisible();
  await page.reload();
  await expect(reportsTo).toHaveCount(1);
  await expect(reportsTo).toBeVisible();
  expect(problems).toEqual([]);
  await page.context().close();
});

test("the new manager sees the report's leave request in approvals", async ({ browser, request }) => {
  const reason = `${marker} leave`;
  // A working day inside the booking window; a day refused for a holiday is skipped.
  for (let offset = 3; leaveIds.length === 0 && offset < 50; offset++) {
    const day = new Date(Date.now() + offset * 86_400_000);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    const date = day.toISOString().slice(0, 10);
    const res = await request.post(`${API}/leave/requests`, {
      headers: { Authorization: `Bearer ${report.token}` },
      data: { leaveType: "UNPAID", startDate: date, endDate: date, reason },
    });
    if (res.ok()) leaveIds.push(((await res.json()) as { id: string }).id);
  }
  expect(leaveIds).toHaveLength(1);

  const page = await pageAs(browser, manager);
  const problems = watchProblems(page);
  await page.goto("/leave/approvals");
  // While a page streams in, its content is briefly there twice.
  await expect(page.getByText(reason)).toHaveCount(1);
  await expect(page.getByText(reason)).toBeVisible();
  expect(problems).toEqual([]);
  await page.context().close();
});

test("making the manager report to their own report is refused with a message", async ({ browser, request }) => {
  const page = await pageAs(browser, hr);
  const picker = await setManagerInUi(page, manager, report);
  await expect(page.getByText(/reporting loop/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`${report.name} has the Employee role`)).toBeVisible();
  await expect(picker).toBeVisible();
  const saved = await callApi<{ manager: { id: string } | null }>(request, hr.token, "GET", `/employees/${manager.id}`);
  expect(saved.manager).toBeNull();
  await page.context().close();
});

test("deactivating the manager asks what happens to their report", async ({ browser, request }) => {
  const page = await pageAs(browser, hr);
  await page.goto(`/employees/profile?id=${manager.id}`);
  const dialog = page.getByRole("dialog", { name: new RegExp(`Deactivate ${manager.name}`) });
  await clickToShow(page.getByRole("button", { name: "•••" }), page.getByRole("button", { name: "Deactivate Account" }));
  await page.getByRole("button", { name: "Deactivate Account" }).click();
  await expect(dialog.getByText("1 person reports to E2E")).toBeVisible();
  await dialog.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/pick a new manager/i);
  await dialog.getByLabel("Leave them without a manager").check();
  await dialog.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page).toHaveURL(/\/employees(\?|$)/, { timeout: 20_000 });
  const saved = await callApi<{ manager: { id: string } | null }>(request, hr.token, "GET", `/employees/${report.id}`);
  expect(saved.manager).toBeNull();
  await page.context().close();
});
