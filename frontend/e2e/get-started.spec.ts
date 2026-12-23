import { test, expect, watchProblems } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, signInApi, type Person } from "./api";

type Progress = { steps: { key: string; title: string; done: boolean; href: string }[]; doneCount: number; total: number; dismissed: boolean };

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
let hr: Person;
let progress: Progress;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  test.setTimeout(120_000);
  // A new HR admin has never dismissed the checklist, so no other spec or person changes what they see.
  hr = await createPerson(request, "Setup", "HR_ADMIN");
  progress = await callApi<Progress>(request, hr.token, "GET", "/setup/progress");
});

test.afterAll(async ({ request }) => {
  const admin = await signInApi(request, "SUPER_ADMIN");
  await callApi(request, admin.token, "PATCH", `/employees/${hr.id}/deactivate`);
});

test("only HR and super admins get the checklist", async ({ request }) => {
  const employee = await signInApi(request, "EMPLOYEE");
  const res = await request.fetch(`${API}/setup/progress`, { headers: { Authorization: `Bearer ${employee.token}` } });
  expect(res.status()).toBe(403);
  expect(progress.dismissed).toBe(false);
  expect(progress.doneCount).toBe(progress.steps.filter((s) => s.done).length);
});

test("an HR admin sees the checklist, dismisses it and brings it back", async ({ browser }) => {
  test.skip(progress.doneCount === progress.total, "This company has finished setup, so the panel is hidden");
  test.setTimeout(120_000);
  const page = await pageAs(browser, hr);
  const problems = watchProblems(page);
  const panel = page.getByRole("region", { name: "Get started" });
  const show = page.getByRole("button", { name: /Show setup checklist/ });

  await page.goto("/dashboard");
  await expect(panel).toBeVisible();
  await expect(panel.getByText(`${progress.doneCount} of ${progress.total} steps done`)).toBeVisible();
  await expect(panel.getByRole("progressbar")).toHaveAttribute("aria-valuenow", String(Math.round((progress.doneCount / progress.total) * 100)));
  for (const step of progress.steps) {
    const row = panel.locator(`[data-step="${step.key}"]`);
    await expect(row).toHaveAttribute("data-done", String(step.done));
    if (!step.done) await expect(row.getByRole("link")).toHaveAttribute("href", step.href);
  }

  await clickToShow(panel.getByRole("button", { name: "Dismiss" }), show);
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(show).toBeVisible();
  await expect(panel).toBeHidden();

  await clickToShow(show, panel);
  await page.reload();
  await expect(panel).toBeVisible();
  expect(problems).toEqual([]);
  await page.context().close();
});
