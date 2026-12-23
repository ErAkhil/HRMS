import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { test, expect, ACCOUNTS, storageFor, type Role } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, signInApi, type Person } from "./api";

// The signed-out contact form is covered in pending-features.spec.ts.
const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";

test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const incoming = (page: Page) => page.getByRole("dialog", { name: /^incoming (audio|video) call$/i });
const inCall = (page: Page) => page.getByRole("dialog", { name: /^call with /i });
const hangUp = (page: Page) => inCall(page).getByRole("button", { name: "End call" }).click();
const accept = (page: Page) => incoming(page).getByRole("button", { name: "Accept" }).click();

async function openAs(browser: Browser, role: Role) {
  return (await browser.newContext({ storageState: storageFor(role) })).newPage();
}

async function deleteTask(request: APIRequestContext, token: string, id: string) {
  const res = await request.delete(`${API}/tasks/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.ok()).toBe(true);
}

test.describe("with people of their own", () => {
  let caller: Person;
  let callee: Person;
  let third: Person;
  let callerPage: Page;
  let calleePage: Page;
  let adminToken = "";

  /** Calls again when nothing rings: the other browser's socket may not have been connected yet. */
  async function ring(...ringing: Page[]) {
    await expect(async () => {
      if (await inCall(callerPage).isVisible()) await hangUp(callerPage);
      await callerPage.getByRole("button", { name: "Audio call" }).click({ timeout: 2000 });
      for (const page of ringing) await expect(incoming(page)).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 45_000 });
    await expect(inCall(callerPage)).toContainText("Calling…");
  }

  const userIdOf = async (request: APIRequestContext, as: Person, person: Person) => {
    const users = await callApi<{ userId: string; name: string }[]>(request, as.token, "GET", "/dm/users");
    return users.find((u) => u.name === person.name)?.userId;
  };

  const soundTime = (page: Page) => inCall(page).locator("audio").evaluate((el: HTMLMediaElement) => el.paused ? 0 : el.currentTime);

  async function expectPlaying(page: Page) {
    await expect.poll(() => soundTime(page), { timeout: 30_000 }).toBeGreaterThan(0);
    const before = await soundTime(page);
    await expect.poll(() => soundTime(page)).toBeGreaterThan(before);
  }

  test.beforeAll(async ({ browser, request }) => {
    test.setTimeout(180_000);
    adminToken = (await signInApi(request, "SUPER_ADMIN")).token;
    caller = await createPerson(request, "HuntCaller");
    callee = await createPerson(request, "HuntCallee");
    third = await createPerson(request, "HuntThird");

    callerPage = await pageAs(browser, caller);
    calleePage = await pageAs(browser, callee);
    for (const page of [callerPage, calleePage]) await page.context().grantPermissions(["microphone", "camera"]);

    const targetUserId = await userIdOf(request, caller, callee);
    const { id } = await callApi<{ id: string }>(request, caller.token, "POST", "/dm/conversations", { targetUserId });
    await callerPage.goto(`/collaboration/messages?dm=${id}`);
    await expect(callerPage.getByText("Direct message", { exact: true })).toBeVisible();
  });

  test.afterAll(async ({ request }) => {
    for (const page of [callerPage, calleePage]) await page?.context().close();
    for (const person of [caller, callee, third]) {
      if (person) await callApi(request, adminToken, "PATCH", `/employees/${person.id}/deactivate`);
    }
  });

  test("a call rings on the tasks page and goes on after moving to another page", async () => {
    await calleePage.goto("/tasks");
    await ring(calleePage);
    await accept(calleePage);
    await expectPlaying(calleePage);

    // The call covers the page, so the link gets the click directly instead of through the mouse.
    await calleePage.getByRole("main").locator('a[href="/tasks/kanban"]').first().dispatchEvent("click");
    await expect(calleePage).toHaveURL(/\/tasks\/kanban/);
    await expect(calleePage.getByRole("heading", { name: "Kanban Board" })).toBeAttached();
    for (const page of [callerPage, calleePage]) {
      await expect(inCall(page)).toContainText("In call");
      await expectPlaying(page);
    }

    await hangUp(calleePage);
    await expect(inCall(callerPage)).toBeHidden();
    await expect(inCall(calleePage)).toBeHidden();
  });

  test("two tabs ring, and answering in one stops the other", async () => {
    await calleePage.goto("/tasks");
    const secondTab = await calleePage.context().newPage();
    try {
      await secondTab.goto("/tasks/kanban");
      await ring(calleePage, secondTab);
      await accept(secondTab);
      await expect(incoming(calleePage)).toBeHidden();
      await expect(inCall(secondTab)).toContainText("In call");
      await expect(inCall(calleePage)).toBeHidden();
      await expect(inCall(callerPage)).toContainText("In call");
      await hangUp(callerPage);
      await expect(inCall(secondTab)).toBeHidden();
    } finally {
      await secondTab.close();
    }
  });

  test("a call nobody answers stops on both sides", async () => {
    test.setTimeout(150_000);
    await calleePage.goto("/tasks");
    await ring(calleePage);
    await expect(callerPage.getByText("No answer.")).toBeVisible({ timeout: 60_000 });
    await expect(inCall(callerPage)).toBeHidden();
    await expect(incoming(calleePage)).toBeHidden();
  });

  test("closing the tab during a call ends it for the other person", async () => {
    const tab = await calleePage.context().newPage();
    await calleePage.goto("about:blank");
    await tab.goto("/tasks");
    await ring(tab);
    await accept(tab);
    await expect(inCall(callerPage)).toContainText("In call");
    // This way of closing lets the page run its leaving handlers, as a person closing the tab does.
    await tab.close({ runBeforeUnload: true });
    await expect(inCall(callerPage)).toBeHidden({ timeout: 25_000 });
  });

  test("two bell links in a row each open their own conversation", async ({ request }) => {
    await calleePage.goto("/tasks");
    const bell = calleePage.getByRole("button", { name: "View Notifications" });
    const stamp = Date.now();
    const senders = [{ person: caller, text: `Hunt first ${stamp}` }, { person: third, text: `Hunt second ${stamp}` }];
    const item = (text: string) => calleePage.getByRole("menuitem").filter({ hasText: text }).first();

    await clickToShow(bell, calleePage.getByRole("link", { name: "Go to Messages" }));
    for (const { person, text } of senders) {
      const targetUserId = await userIdOf(request, person, callee);
      const { id } = await callApi<{ id: string }>(request, person.token, "POST", "/dm/conversations", { targetUserId });
      // Sent again when it does not show: the socket may not have been connected yet.
      await expect(async () => {
        await callApi(request, person.token, "POST", "/dm/messages", { conversationId: id, content: text });
        await expect(item(text)).toBeVisible({ timeout: 4000 });
      }).toPass({ timeout: 30_000 });
    }

    for (const { person, text } of senders) {
      await clickToShow(bell, item(text));
      await item(text).getByRole("link").click();
      const header = calleePage.getByText("Direct message", { exact: true }).locator("..");
      await expect(header).toContainText(person.name);
    }
  });

  test("a refused claim decision shows the real reason", async ({ browser, request }) => {
    const marker = `HuntClaim${Date.now()}`;
    const claim = await callApi<{ id: string }>(request, third.token, "POST", "/reimbursements", {
      category: "MEALS", amount: 120, date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), description: `${marker} lunch`,
    });
    const page = await openAs(browser, "SUPER_ADMIN");
    try {
      await page.goto(`/payroll/reimbursements?search=${marker}`);
      // Opening and closing the form proves React has hydrated, so the one click that counts is not lost.
      const heading = page.getByRole("heading", { name: /submit reimbursement claim/i });
      await clickToShow(page.getByRole("button", { name: /submit claim/i }).first(), heading);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(heading).toBeHidden();

      await callApi(request, adminToken, "PATCH", `/reimbursements/${claim.id}/reject`);
      await page.getByRole("row").filter({ hasText: marker }).getByRole("button", { name: "Approve" }).click();
      await expect(page.getByText("Claim is already rejected")).toBeVisible();
    } finally {
      await page.context().close();
    }
  });

  test("a shift given on Monday is still on Monday after a reload", async ({ browser, request }) => {
    const { days } = await callApi<{ days: { date: string; dayName: string }[] }>(request, adminToken, "GET", "/attendance/shifts/week");
    const monday = days.findIndex((d) => d.dayName === "Mon");
    expect(monday).toBeGreaterThanOrEqual(0);
    const page = await openAs(browser, "SUPER_ADMIN");
    try {
      await page.goto("/attendance/scheduling");
      const shifts = page.getByRole("row").filter({ hasText: third.name }).getByRole("combobox");
      await expect(shifts).toHaveCount(7);
      await expect(async () => {
        await shifts.nth(monday).selectOption("NOT_SET");
        await shifts.nth(monday).selectOption("EVENING");
        await expect(page.getByText("Shift updated")).toBeVisible({ timeout: 5000 });
      }).toPass({ timeout: 30_000 });

      await page.reload();
      await expect(shifts).toHaveCount(7);
      for (let day = 0; day < 7; day++) await expect(shifts.nth(day)).toHaveValue(day === monday ? "EVENING" : "NOT_SET");
    } finally {
      await page.context().close();
      await callApi(request, adminToken, "POST", "/attendance/shifts/assignment/clear", { employeeId: third.id, date: days[monday].date });
    }
  });
});

test.describe("as an employee", () => {
  test.use({ storageState: storageFor("EMPLOYEE") });

  /** Where the web server sends this user, asked the way Next.js prefetches a link, so no page is rendered in full. */
  async function isDenied(page: Page, href: string) {
    const res = await page.request.get(href, { maxRedirects: 0, headers: { RSC: "1", "Next-Router-Prefetch": "1" } });
    return (res.headers().location ?? "").includes("denied=1");
  }

  test("home and tasks have no links to pages that refuse an employee", async ({ page }) => {
    await page.goto("/tasks");
    // Proves the check itself can see a refusal.
    expect(await isDenied(page, "/tasks/projects")).toBe(true);

    for (const path of ["/dashboard", "/tasks"]) {
      await page.goto(path);
      const links = page.getByRole("main").locator('a[href^="/"]');
      await expect(links.first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      const hrefs = new Set(await links.evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? "")));
      const denied: string[] = [];
      for (const href of hrefs) if (await isDenied(page, href)) denied.push(href);
      expect(denied, `links on ${path}`).toEqual([]);
    }
  });

  test("search finds a colleague without a link, and offers no projects", async ({ page, request }) => {
    const manager = await signInApi(request, "MANAGER");
    const [project] = await callApi<{ name: string }[]>(request, manager.token, "GET", "/tasks/projects");
    expect(project, "the demo data has a project").toBeTruthy();

    await page.goto("/dashboard");
    const search = page.getByPlaceholder("Search employees, meetings, tasks...");
    const colleague = page.locator("header").getByRole("button").filter({ hasText: manager.name });
    // Typing before React hydrates searches for nothing.
    await expect(async () => {
      await search.fill("");
      await search.fill(manager.name.split(" ")[0]);
      await expect(colleague.first()).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 30_000 });
    await expect(colleague.first()).toBeDisabled();

    const answer = page.waitForResponse((r) => r.request().method() === "POST" && (r.request().postData() ?? "").includes(project.name.toLowerCase()));
    await search.fill(project.name);
    expect(await (await answer).text()).not.toContain("/tasks/projects");
    await expect(page.locator("header").getByText("Projects", { exact: true })).toHaveCount(0);
  });

  test("a new task starts at medium priority", async ({ page, request }) => {
    const { token } = await signInApi(request, "EMPLOYEE");
    const title = `E2E Hunt priority ${Date.now()}`;
    const mine = async () => (await callApi<{ id: string; title: string; priority: string }[]>(request, token, "GET", "/tasks/my")).find((t) => t.title === title);
    try {
      await page.goto("/tasks");
      await clickToShow(page.getByRole("button", { name: "New Task" }).first(), page.locator("#task-title"));
      await expect(page.locator("#task-priority")).toHaveValue("MEDIUM");
      await page.locator("#task-title").fill(title);
      await page.getByRole("button", { name: "Create Task" }).click();
      await expect(page.getByText("Task created successfully!")).toBeVisible();
      expect((await mine())?.priority).toBe("MEDIUM");
    } finally {
      const task = await mine();
      if (task) await deleteTask(request, token, task.id);
    }
  });

  test("a cleared due date stays cleared", async ({ page, request }) => {
    const { token } = await signInApi(request, "EMPLOYEE");
    const title = `E2E Hunt due ${Date.now()}`;
    const dueDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const { id } = await callApi<{ id: string }>(request, token, "POST", "/tasks", { title, dueDate });
    try {
      await page.goto("/tasks/kanban");
      const card = page.getByRole("main").locator("div.group").filter({ hasText: title });
      await expect(card).toBeVisible();
      await expect(card).not.toContainText("No due date");
      await card.hover();
      const edit = card.getByRole("button", { name: "Edit", exact: true });
      await clickToShow(card.getByRole("button").first(), edit);
      await edit.click();
      await expect(page.locator('input[name="dueDate"]')).toHaveValue(dueDate);
      await page.locator('input[name="dueDate"]').fill("");
      await page.getByRole("button", { name: "Save Changes" }).click();
      await expect(page.getByText("Task updated!")).toBeVisible();
      await page.reload();
      await expect(card).toContainText("No due date");
    } finally {
      await deleteTask(request, token, id);
    }
  });
});

test("a manager can open performance analytics and is not offered Add Employee", async ({ browser }) => {
  const page = await openAs(browser, "MANAGER");
  try {
    await page.goto("/performance/analytics");
    await expect(page.getByRole("heading", { name: "Performance Analytics" })).toBeVisible();
    await expect(page).toHaveURL(/\/performance\/analytics/);
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "Employee Directory" })).toBeVisible();
    await expect(page.getByRole("button", { name: /add employee/i })).toHaveCount(0);
  } finally {
    await page.context().close();
  }
});

test("nobody can change their own role in Users & Roles", async ({ browser }) => {
  const page = await openAs(browser, "SUPER_ADMIN");
  try {
    await page.goto(`/admin/users?search=${encodeURIComponent(ACCOUNTS.SUPER_ADMIN.email)}`);
    const role = page.getByRole("row").filter({ hasText: ACCOUNTS.SUPER_ADMIN.email }).getByRole("combobox");
    await expect(role).toBeDisabled();
    // The owner's role is locked too; this title belongs only to the rule about your own role.
    await expect(role).toHaveAttribute("title", "You can't change your own role");
  } finally {
    await page.context().close();
  }
});

test("signing in never leaves for the site named in callbackUrl", async ({ page, baseURL }) => {
  await page.goto("/login?callbackUrl=//example.com");
  await page.getByPlaceholder("you@company.com").fill(ACCOUNTS.EMPLOYEE.email);
  await page.getByPlaceholder("••••••••").fill(ACCOUNTS.EMPLOYEE.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
});
