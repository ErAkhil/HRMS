import { ACCOUNTS, test, expect, watchProblems } from "./fixtures";
import { callApi, createPerson, pageAs, type Person } from "./api";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
const marker = `Imp${Date.now()}`;
const lower = marker.toLowerCase();
const department = `Dept ${marker}`;
let hr: Person;

const csv = (joinDate: string) => [
  "firstName,lastName,email,role,title,department,managerEmail,joinDate,annualSalary",
  `Lead,${marker},e2e.lead.${lower}@example.com,MANAGER,Team Lead,"${department}",,2026-01-05,"1,200,000"`,
  `Dev,${marker},e2e.dev.${lower}@example.com,EMPLOYEE,Developer,"${department}",e2e.lead.${lower}@example.com,${joinDate},900000`,
  `Qa,${marker},e2e.qa.${lower}@example.com,,Tester,"${department}",e2e.lead.${lower}@example.com,,`,
].join("\r\n");

const file = (joinDate: string) => ({ name: "people.csv", mimeType: "text/csv", buffer: Buffer.from(csv(joinDate)) });

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  test.setTimeout(60_000);
  hr = await createPerson(request, "ImpHr", "HR_ADMIN");
});

test.afterAll(async ({ request }) => {
  test.setTimeout(60_000);
  if (!hr) return;
  const found = await callApi<{ items: { id: string }[] }>(request, hr.token, "GET", `/employees?search=${marker}`);
  for (const { id } of found.items) await callApi(request, hr.token, "PATCH", `/employees/${id}/deactivate`);
  const departments = await callApi<{ id: string; name: string }[]>(request, hr.token, "GET", "/employees/departments");
  const created = departments.find((d) => d.name === department);
  if (created) await request.delete(`${API}/departments/${created.id}`, { headers: { Authorization: `Bearer ${hr.token}` } });
  const admin = await callApi<{ accessToken: string }>(request, null, "POST", "/auth/login", ACCOUNTS.SUPER_ADMIN);
  await callApi(request, admin.accessToken, "PATCH", `/employees/${hr.id}/deactivate`);
});

test("HR imports a CSV: a bad row is shown and blocks the import, the fixed file goes in", async ({ browser }) => {
  const page = await pageAs(browser, hr);
  const problems = watchProblems(page);
  await page.goto("/employees");
  await page.getByRole("link", { name: "Import from CSV" }).click();
  await expect(page.getByRole("heading", { name: "Import employees from CSV" })).toBeVisible();

  const picker = page.getByLabel("CSV file");
  await picker.setInputFiles(file("2026-02-30"));
  await expect(page.getByText("1 with errors")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Join date must be a real date/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d+ employees$/ })).toHaveCount(0);

  await picker.setInputFiles(file("2026-02-03"));
  await expect(page.getByText("3 ready")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`New departments will be created: ${department}`)).toBeVisible();
  // Test addresses must not receive real emails.
  await page.getByLabel("Send an invitation email now").uncheck();
  await page.getByRole("button", { name: "Import 3 employees" }).click();
  await expect(page.getByRole("heading", { name: "3 employees added" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/No invitations were sent/)).toBeVisible();

  await page.getByRole("link", { name: "Go to the directory" }).click();
  await page.goto(`/employees?search=${marker}`);
  await expect(page.getByRole("main").getByText("3 results")).toBeVisible();
  expect(problems).toEqual([]);
  await page.context().close();
});

test("the imported managers are linked and a second import of the same file is refused", async ({ request }) => {
  const found = await callApi<{ items: { id: string; firstName: string; manager: { firstName: string } | null; role: string | null }[] }>(
    request, hr.token, "GET", `/employees?search=${marker}`,
  );
  const byName = new Map(found.items.map((e) => [e.firstName, e]));
  expect(byName.get("Dev")?.manager?.firstName).toBe("Lead");
  expect(byName.get("Qa")?.manager?.firstName).toBe("Lead");
  expect(byName.get("Lead")?.role).toBe("MANAGER");

  const again = await request.post(`${API}/employees/import/commit`, {
    headers: { Authorization: `Bearer ${hr.token}` },
    data: { rows: [{ firstName: "Lead", email: `e2e.lead.${lower}@example.com` }] },
  });
  expect(again.status()).toBe(400);
});

test("the preview counts the file against the plan's seats before anything is saved", async ({ request }) => {
  const preview = await callApi<{ seats: { adding: number; used: number; blocked: boolean } }>(request, hr.token, "POST", "/employees/import/preview", {
    rows: [{ firstName: "Seat", email: `e2e.seat.${lower}@example.com` }],
  });
  expect(preview.seats.adding).toBe(1);
  expect(preview.seats.used).toBeGreaterThan(0);
  expect(typeof preview.seats.blocked).toBe("boolean");
});
