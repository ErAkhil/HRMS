import { test, expect, storageFor, watchProblems } from "./fixtures";
import { clickToShow, createPerson } from "./api";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
const stamp = Date.now();
const name = `Intro Tester${stamp}`;
const email = `e2e.intro.${stamp}@example.com`;

test.describe.configure({ mode: "serial" });

test("an anonymous visitor introduces themselves from the careers page", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  const problems = watchProblems(page);
  await page.goto("/careers");
  await page.getByRole("link", { name: "Introduce yourself →" }).first().click();
  await expect(page).toHaveURL(/\/careers\/introduce$/);

  await page.getByLabel("Full name *").fill(name);
  await page.getByLabel("Email *").fill(email);
  await page.getByLabel("Area you work in *").selectOption("ENGINEERING");
  await page.getByLabel(/Role you.d like/).fill("Backend engineer");
  await page.getByLabel(/Years of experience/).fill("4");
  await page.getByLabel(/Location/).fill("Pune, India");
  await page.getByLabel(/Portfolio or GitHub/).fill("https://github.com/e2e-intro");
  const intro = page.getByLabel("A short introduction *");
  await intro.fill("Short");
  await expect(page.getByText("5 / 2000")).toBeVisible();
  await intro.fill("I build reliable backend systems with NestJS and PostgreSQL, and I would love to help Monja grow.");
  await page.getByLabel(/I agree that Monja may store this information/).check();

  const success = page.getByRole("heading", { name: "Thank you, Intro!" });
  await clickToShow(page.getByRole("button", { name: "Send my introduction" }), success);
  await expect(page.getByText(email)).toBeVisible();
  expect(problems).toEqual([]);
  await page.context().close();
});

test.describe("portal", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("a super admin finds the introduction and changes its status", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/admin/talent");
    const search = page.getByRole("searchbox", { name: "Search introductions" });
    await search.fill(email);
    await search.press("Enter");
    await expect(page).toHaveURL(/search=/);
    await page.getByRole("link", { name }).click();

    const dialog = page.getByRole("dialog", { name });
    await expect(dialog.getByText("Backend engineer")).toBeVisible();
    await dialog.getByLabel("Status").selectOption("CONTACTED");
    await dialog.getByLabel("Internal note").fill("Strong backend profile");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByText("Saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("dialog", { name }).getByLabel("Status")).toHaveValue("CONTACTED");
    await expect(page.getByRole("dialog", { name }).getByLabel("Internal note")).toHaveValue("Strong backend profile");

    await page.goto(`/admin/talent?status=CONTACTED&search=${encodeURIComponent(email)}`);
    await expect(page.getByRole("link", { name })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("a super admin can delete an introduction permanently", async ({ page }) => {
    await page.goto(`/admin/talent?search=${encodeURIComponent(email)}`);
    await page.getByRole("link", { name }).click();
    const dialog = page.getByRole("dialog", { name });
    await dialog.getByRole("button", { name: "Delete permanently" }).click();
    await expect(dialog.getByText("This removes everything they sent. It can’t be undone.")).toBeVisible();
    await dialog.getByRole("button", { name: "Yes, delete permanently" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    await expect(page.getByText("No introductions here yet")).toBeVisible();
  });
});

test("an HR admin cannot read introductions through the API", async ({ request }) => {
  const hr = await createPerson(request, "TalentHr", "HR_ADMIN");
  const res = await request.get(`${API}/careers/introductions`, { headers: { Authorization: `Bearer ${hr.token}` } });
  expect(res.status()).toBe(403);
});
