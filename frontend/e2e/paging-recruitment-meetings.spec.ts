import { execFileSync } from "node:child_process";
import type { APIRequestContext } from "@playwright/test";
import { test, expect, storageFor, watchProblems } from "./fixtures";
import { callApi, signInApi } from "./api";

type Counts = { upcoming: number; live: number; past: number };
type MeetingItem = { id: string; title: string; scheduledAt: string };
type MeetingPage = { items: MeetingItem[]; total: number; page: number; pageSize: number; counts: Counts };

// Meetings can only be booked in the future, so past ones are booked ahead and then moved back in the test database.
const CONTAINER = process.env.E2E_DB_CONTAINER ?? "hrms-postgres";
const DB = process.env.E2E_DB_NAME ?? "hrms_test_copy";
const moveMeeting = (id: string, at: Date) =>
  execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=1", "-tAc", `update meetings set "scheduledAt" = '${at.toISOString()}' where id = '${id}'`]);

const PAGE_SIZE = 25;
const marker = `Paging${Date.now()}`;
const pad = (n: number) => String(n).padStart(2, "0");
const lastPage = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

test.use({ storageState: storageFor("SUPER_ADMIN") });

test.describe("meetings", () => {
  test.describe.configure({ mode: "serial" });
  const PAST = 27;
  const pastTitle = (n: number) => `${marker} past ${pad(n)}`;
  const liveTitle = `${marker} live`;
  let token = "";

  // The API reads date and time in its own time zone, which is this machine's on the test copy.
  const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  const pastPage = (request: APIRequestContext, page: number) =>
    callApi<MeetingPage>(request, token, "GET", `/meetings?when=past&page=${page}`);

  test.beforeAll(async ({ request }) => {
    test.setTimeout(180_000);
    token = (await signInApi(request, "SUPER_ADMIN")).token;
    const [someone] = await callApi<{ id: string }[]>(request, token, "GET", "/meetings/employees");
    let slot = 0;
    const schedule = async (title: string, at: Date, durationMins: number) => {
      const ahead = new Date(Date.now() + (2 + slot++) * 86_400_000);
      ahead.setHours(9, 0, 0, 0);
      const { id } = await callApi<{ id: string }>(request, token, "POST", "/meetings", {
        title, type: "Team", date: localDay(ahead), time: localTime(ahead), durationMins, platform: "Zoom", participantIds: [someone.id],
      });
      moveMeeting(id, at);
    };
    // Days before the oldest past meeting, so this run's meetings end the past tab even when earlier runs left theirs; 01 is the oldest.
    const { counts } = await pastPage(request, 1);
    const oldest = (await pastPage(request, lastPage(counts.past))).items.at(-1);
    const before = new Date(Math.min(Date.now(), oldest ? new Date(oldest.scheduledAt).getTime() : Date.now()));
    before.setHours(9, 0, 0, 0);
    for (let n = 1; n <= PAST; n++) await schedule(pastTitle(n), new Date(before.getTime() - (PAST + 1 - n) * 86_400_000), 30);
    await schedule(liveTitle, new Date(Date.now() - 5 * 60_000), 120);
  });

  test("the past tab pages like the API and keeps the tab in the address", async ({ page, request }) => {
    const problems = watchProblems(page);
    const { counts: { past } } = await pastPage(request, 1);
    const last = lastPage(past);
    const [onLast, onPrevious] = await Promise.all([pastPage(request, last), pastPage(request, last - 1)]);
    expect(onLast.items.at(-1)?.title).toBe(pastTitle(1));
    const cards = page.locator("main").getByRole("heading", { level: 3 });
    const tabs = page.getByRole("navigation", { name: "Meeting tabs" });
    const pages = page.getByRole("navigation", { name: "Pages" });

    await page.goto("/collaboration/meetings?when=past&page=99");
    await expect(page).toHaveURL(new RegExp(`when=past.*page=${last}`));
    await expect(cards).toHaveText(onLast.items.map((m) => m.title));
    await expect(cards.last()).toHaveText(pastTitle(1));
    await expect(pages).toContainText(`${(last - 1) * PAGE_SIZE + 1}–${past} of ${past}`);
    await expect(tabs.getByRole("link", { name: /^Past/ })).toContainText(String(past));

    await pages.getByRole("link", { name: "Previous" }).click();
    await expect(page).toHaveURL(/when=past/);
    await expect(page).not.toHaveURL(new RegExp(`page=${last}`));
    await expect(cards).toHaveText(onPrevious.items.map((m) => m.title));

    await tabs.getByRole("link", { name: /^Live/ }).click();
    await expect(page).toHaveURL(/when=live/);
    await expect(page).not.toHaveURL(/page=/);
    await expect(page.getByRole("heading", { level: 3, name: liveTitle })).toBeVisible();
    await expect(page.getByText(/meetings? in progress/)).toBeVisible();

    await tabs.getByRole("link", { name: /^Upcoming/ }).click();
    await expect(page).not.toHaveURL(/when=|page=/);
    expect(problems).toEqual([]);
  });

  test("the dashboard and the overview show live and today's meetings from counts", async ({ page, request }) => {
    const problems = watchProblems(page);
    const { counts: { live } } = await pastPage(request, 1);
    await page.goto("/dashboard");
    const collaboration = page.locator(".card-p").filter({ has: page.getByRole("heading", { name: "Collaboration", exact: true }) });
    if (live <= 2) await expect(collaboration.getByText(liveTitle)).toBeVisible();
    else await expect(collaboration.getByRole("link", { name: `+${live - 2} more live` })).toBeVisible();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60_000);
    const { count } = await callApi<{ count: number }>(
      request, token, "GET", `/meetings/count?from=${today.toISOString()}&to=${tomorrow.toISOString()}`,
    );
    await page.goto("/collaboration");
    await expect(page.getByRole("main").getByText("Meetings Today", { exact: true }).locator("xpath=following-sibling::p[1]")).toHaveText(String(count));
    expect(problems).toEqual([]);
  });
});

test.describe("recruitment candidates", () => {
  test.describe.configure({ mode: "serial" });
  const PEOPLE = 27;
  const name = (n: number) => `C${pad(n)} ${marker}`;
  const ids: string[] = [];
  let token = "";
  let jobId = "";

  test.beforeAll(async ({ request }) => {
    test.setTimeout(180_000);
    token = (await signInApi(request, "SUPER_ADMIN")).token;
    ({ id: jobId } = await callApi<{ id: string }>(request, token, "POST", "/recruitment/jobs", {
      title: `Job ${marker}`, department: "QA", location: "Remote", type: "Full-time",
    }));
    for (let n = 1; n <= PEOPLE; n++) {
      const { id } = await callApi<{ id: string }>(request, token, "POST", "/recruitment/candidates", {
        jobId, name: name(n), email: `e2e.${marker.toLowerCase()}.${n}@example.com`,
      });
      ids.push(id);
    }
    for (const id of ids.slice(0, 3)) await callApi(request, token, "PATCH", `/recruitment/candidates/${id}/stage`, { stage: "INTERVIEW" });
  });

  test.afterAll(async ({ request }) => {
    await callApi(request, token, "PATCH", `/recruitment/jobs/${jobId}`, { isActive: false });
  });

  test("candidates page through a job with stage counts from the API", async ({ page }) => {
    const problems = watchProblems(page);
    const rows = page.getByRole("row", { name: new RegExp(marker) });
    const stages = page.getByRole("navigation", { name: "Stages" });
    const pages = page.getByRole("navigation", { name: "Pages" });

    await page.goto(`/recruitment/candidates?jobId=${jobId}`);
    await expect(stages.getByRole("link", { name: `All (${PEOPLE})` })).toBeVisible();
    await expect(stages.getByRole("link", { name: `Applied (${PEOPLE - 3})` })).toBeVisible();
    await expect(stages.getByRole("link", { name: "Interview (3)" })).toBeVisible();
    await expect(rows).toHaveCount(PAGE_SIZE);
    const first = await rows.allTextContents();

    await pages.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(rows).toHaveCount(PEOPLE - PAGE_SIZE);
    expect(new Set([...first, ...await rows.allTextContents()]).size).toBe(PEOPLE);

    await stages.getByRole("link", { name: "Interview (3)" }).click();
    await expect(page).toHaveURL(new RegExp(`jobId=${jobId}.*stage=INTERVIEW`));
    await expect(page).not.toHaveURL(/page=/);
    await expect(rows).toHaveCount(3);
    await expect(stages.getByRole("link", { name: `All (${PEOPLE})` })).toBeVisible();

    await stages.getByRole("link", { name: `All (${PEOPLE})` }).click();
    await expect(page).not.toHaveURL(/stage=/);
    const search = page.getByRole("searchbox", { name: "Search candidates" });
    await search.fill("C1");
    await search.press("Enter");
    await expect(page).toHaveURL(new RegExp(`jobId=${jobId}.*search=C1`));
    await expect(stages.getByRole("link", { name: "All (10)" })).toBeVisible();
    await expect(rows).toHaveCount(10);

    await page.goto(`/recruitment/candidates?jobId=${jobId}&page=99`);
    await expect(page).toHaveURL(/page=2/);
    await expect(rows).toHaveCount(PEOPLE - PAGE_SIZE);
    expect(problems).toEqual([]);
  });

  test("changing a stage updates the counts", async ({ page }) => {
    const problems = watchProblems(page);
    const stages = page.getByRole("navigation", { name: "Stages" });
    await page.goto(`/recruitment/candidates?jobId=${jobId}`);
    const offer = stages.getByRole("link", { name: "Offer (1)" });
    // A change before React hydrates is lost, so choose again until the count moves.
    await expect(async () => {
      await page.getByRole("combobox", { name: `Stage of ${name(PEOPLE)}` }).selectOption("OFFER", { timeout: 2000 });
      await expect(offer).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(stages.getByRole("link", { name: `Applied (${PEOPLE - 4})` })).toBeVisible();
    await expect(stages.getByRole("link", { name: `All (${PEOPLE})` })).toBeVisible();
    expect(problems).toEqual([]);
  });
});
