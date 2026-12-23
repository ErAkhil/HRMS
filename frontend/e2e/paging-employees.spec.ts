import { test, expect, storageFor, watchProblems } from "./fixtures";
import { callApi, clickToShow, signInApi } from "./api";

type Created = { id: string; employeeCode: string };

const PEOPLE = 27;
const marker = `Paging${Date.now()}`;
const people: Created[] = [];
let token = "";

const codeNumber = (person: Created) => Number(/^EMP-(\d+)$/.exec(person.employeeCode)?.[1]);

test.describe.configure({ mode: "serial" });
test.use({ storageState: storageFor("SUPER_ADMIN") });

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  token = (await signInApi(request, "SUPER_ADMIN")).token;
  const hire = (n: number) => callApi<Created>(request, token, "POST", "/employees", {
    firstName: `P${String(n).padStart(2, "0")}`, lastName: marker, email: `e2e.${marker.toLowerCase()}.${n}@example.com`,
    title: "QA", startDate: new Date().toISOString().slice(0, 10), salary: 1000,
  });
  // One at a time, except the last two: those are saved at once to prove they get different codes.
  for (let n = 1; n <= PEOPLE - 2; n++) people.push(await hire(n));
  people.push(...await Promise.all([hire(PEOPLE - 1), hire(PEOPLE)]));
});

test.afterAll(async ({ request }) => {
  test.setTimeout(120_000);
  for (const { id } of people) await callApi(request, token, "PATCH", `/employees/${id}/deactivate`);
});

test("every hire gets the next employee code, also when two are saved at once", () => {
  const codes = people.map(codeNumber).sort((a, b) => a - b);
  expect(codes).toEqual(codes.map((_, i) => codes[0] + i));
});

test("the directory pages through a search and keeps it in the address", async ({ page }) => {
  const problems = watchProblems(page);
  const cards = page.getByRole("heading", { level: 3, name: marker });
  const search = page.getByRole("searchbox", { name: "Search employees" });
  await page.goto("/employees");
  await search.fill(`p ${marker}`);
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`search=.*${marker}`));
  await expect(page.getByText(`${PEOPLE} results`)).toBeVisible();
  await expect(cards).toHaveCount(25);
  const first = await cards.allTextContents();

  const pages = page.getByRole("navigation", { name: "Pages" });
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(cards).toHaveCount(PEOPLE - 25);
  expect(new Set([...first, ...await cards.allTextContents()]).size).toBe(PEOPLE);

  await page.reload();
  await expect(search).toHaveValue(`p ${marker}`);
  await expect(cards).toHaveCount(PEOPLE - 25);

  await page.getByRole("combobox", { name: "Sort by" }).selectOption("newest");
  await expect(page).toHaveURL(/sort=newest/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(cards).toHaveCount(25);

  await page.goto(`/employees?search=${marker}&page=99`);
  await expect(page).toHaveURL(/page=2/);
  await expect(cards).toHaveCount(PEOPLE - 25);
  expect(problems).toEqual([]);
});

test("a department head can be anyone in the company, not only the first people listed", async ({ page }) => {
  const problems = watchProblems(page);
  const name = `Dept ${marker}`;
  const head = `P${PEOPLE} ${marker}`;
  await page.goto("/employees/departments");
  const picker = page.getByRole("searchbox", { name: /department head/i });
  await clickToShow(page.getByRole("button", { name: "+ New Department" }), picker);
  await page.getByLabel(/department name/i).fill(name);
  await picker.fill(marker);
  await expect(page.getByText(`Showing 20 of ${PEOPLE}`)).toBeVisible();
  await picker.fill(head);
  await expect(page.getByRole("button", { name: new RegExp(marker) })).toHaveCount(1);
  await page.getByRole("button", { name: new RegExp(head) }).click();
  await page.getByRole("button", { name: "Create Department" }).last().click();
  await expect(picker).toBeHidden();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(head, { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
