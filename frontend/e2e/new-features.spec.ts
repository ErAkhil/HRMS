import { test, expect, ACCOUNTS, storageFor, watchProblems } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, signInApi } from "./api";

// Every test makes its own records, named with a timestamp, so it can be rerun on the same data.

const DEACTIVATE = { name: "Deactivate", exact: true } as const;
const usersMatching = (search: string) => `/admin/users?search=${encodeURIComponent(search)}`;

test.describe("admin users", () => {
  test("the owner account is protected", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const page = await ctx.newPage();
    await page.goto("/admin/users?role=SUPER_ADMIN");
    const owner = page.getByRole("row").filter({ hasText: "Owner · protected" }).first();
    await expect(owner).toBeVisible();
    await expect(owner.getByLabel(/^role for/i)).toBeDisabled();
    await expect(owner.getByRole("button", DEACTIVATE)).toHaveCount(0);

    await page.goto(usersMatching(ACCOUNTS.EMPLOYEE.email.toLowerCase()));
    const other = page.getByRole("row").filter({ hasText: ACCOUNTS.EMPLOYEE.email.toLowerCase() });
    await expect(other.getByLabel(/^role for/i)).toBeEnabled();
    await expect(other.getByRole("button", DEACTIVATE)).toBeVisible();
    await ctx.close();
  });

  test("other companies' people are not shown anywhere", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const page = await ctx.newPage();
    const outsider = page.getByText("admin@apex.com");
    await page.goto(usersMatching(ACCOUNTS.EMPLOYEE.email.toLowerCase()));
    await expect(page.getByRole("row").filter({ hasText: ACCOUNTS.EMPLOYEE.email.toLowerCase() })).toBeVisible();
    await expect(outsider).toHaveCount(0);
    await page.goto(usersMatching("admin@apex.com"));
    await expect(page.getByText("No users match your filter.")).toBeVisible();
    await expect(outsider).toHaveCount(0);

    await page.goto("/admin/organizations?search=Apex");
    await page.getByRole("link", { name: "Apex Financial Group", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Apex Financial Group" })).toBeVisible();
    await expect(page.getByText("only to the company itself")).toBeVisible();
    await expect(outsider).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Assign HR admin" })).toHaveCount(0);
    await ctx.close();
  });

  // The super admin of the test data is usually the owner too, so this uses someone who isn't.
  test("nobody can deactivate themselves", async ({ browser, request }) => {
    const hr = await createPerson(request, "Hr", "HR_ADMIN");
    const page = await pageAs(browser, hr);
    await page.goto(usersMatching(hr.email));
    const self = page.getByRole("row").filter({ hasText: hr.email });
    await expect(self).toHaveCount(1);
    await expect(self.getByRole("button", DEACTIVATE)).toHaveCount(0);
    await page.goto(usersMatching(ACCOUNTS.EMPLOYEE.email.toLowerCase()));
    const other = page.getByRole("row").filter({ hasText: ACCOUNTS.EMPLOYEE.email.toLowerCase() });
    await expect(other.getByRole("button", DEACTIVATE)).toBeVisible();
    await page.context().close();
  });

  test("the list is paged, and filters live in the address", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const page = await ctx.newPage();
    const problems = watchProblems(page);
    await page.goto("/admin/users?page=9999");
    await expect(page).not.toHaveURL(/page=9999/);
    await expect(page.getByRole("heading", { name: "User Management" })).toBeVisible();

    // Page 2 must exist, or the redirect to page 1 would make the reset below pass without testing it.
    await page.goto("/admin/users?page=2");
    await expect(page).toHaveURL(/[?&]page=2/);
    await expect(async () => {
      await page.getByLabel("Filter by role").selectOption("EMPLOYEE");
      await expect(page).toHaveURL(/[?&]role=EMPLOYEE/, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/[?&]page=/);
    const roles = page.getByLabel(/^role for/i);
    await expect(roles.first()).toBeVisible();
    for (const select of await roles.all()) await expect(select).toHaveValue("EMPLOYEE");

    await page.getByLabel("Search users").fill(ACCOUNTS.EMPLOYEE.email.toLowerCase());
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/[?&]search=/);
    await expect(page.getByRole("row").filter({ hasText: ACCOUNTS.EMPLOYEE.email.toLowerCase() })).toHaveCount(1);
    expect(problems).toEqual([]);
    await ctx.close();
  });
});

test.describe("organizations", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("a company is created, found by search, moved to another plan and deleted", async ({ page }) => {
    const problems = watchProblems(page);
    const stamp = Date.now();
    const name = `E2E Company ${stamp}`;
    const search = async () => {
      await page.getByPlaceholder("Company name or slug").fill(name);
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await expect(page).toHaveURL(/[?&]search=E2E/);
    };

    await page.goto("/admin/organizations");
    const form = page.getByRole("dialog", { name: "New Organization" });
    await clickToShow(page.getByRole("button", { name: "+ New Organization" }), form);
    await form.getByLabel("Organization Name").fill(name);
    await form.getByLabel("Full Name").fill("E2E Admin");
    await form.getByLabel("Email").fill(`e2e.company.${stamp}@example.com`);
    await form.getByRole("button", { name: "Create Organization" }).click();
    await expect(form).toBeHidden();

    await search();
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    const plan = page.getByLabel(`Plan for ${name}`);
    await expect(plan).toHaveValue("PRO");
    await plan.selectOption("PRO_MAX");
    await expect(page.getByText(`${name} is now on Pro Max`)).toBeVisible();
    await page.reload();
    await expect(plan).toHaveValue("PRO_MAX");

    page.on("dialog", (d) => d.accept());
    await expect(async () => {
      const remove = page.getByRole("button", { name: `Delete ${name}` });
      if (await remove.isVisible()) await remove.click({ timeout: 2000 });
      await expect(page).toHaveURL(/\/admin\/organizations$/, { timeout: 5000 });
    }).toPass({ timeout: 30_000 });
    await search();
    await expect(page.getByText("No organizations match")).toBeVisible();
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});

test.describe("recruitment jobs", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("HR posts, edits, closes and reopens a job", async ({ page }) => {
    const problems = watchProblems(page);
    const title = `E2E Job ${Date.now()}`;
    const edited = `${title} edited`;
    const card = (name: string) => page.locator(".card-p").filter({ has: page.getByRole("heading", { name, exact: true }) });

    await page.goto("/recruitment/jobs");
    const form = page.getByRole("dialog", { name: "Post a Job" });
    await clickToShow(page.getByRole("button", { name: "+ Post a Job" }), form);
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Department").fill("Engineering");
    await form.getByLabel("Type").selectOption("Contract");
    await form.getByLabel("Location").fill("Remote");
    await form.getByRole("button", { name: "Post Job" }).click();
    await expect(form).toBeHidden();
    await expect(card(title)).toContainText("Contract");
    await expect(card(title).getByText("Active", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: `Edit ${title}`, exact: true }).click();
    const editForm = page.getByRole("dialog", { name: "Edit Job" });
    await expect(editForm.getByLabel("Location")).toHaveValue("Remote");
    await editForm.getByLabel("Title").fill(edited);
    await editForm.getByLabel("Location").fill("Pune (Hybrid)");
    await editForm.getByRole("button", { name: "Save Changes" }).click();
    await expect(editForm).toBeHidden();
    await expect(card(edited)).toContainText("Pune (Hybrid)");
    await expect(card(title)).toHaveCount(0);

    await page.getByRole("button", { name: `Close ${edited}`, exact: true }).click();
    await expect(card(edited).getByText("Closed", { exact: true })).toBeVisible();
    await page.reload();
    await expect(card(edited).getByText("Closed", { exact: true })).toBeVisible();

    await clickToShow(
      page.getByRole("button", { name: `Reopen ${edited}`, exact: true }),
      card(edited).getByText("Active", { exact: true }),
    );
    await page.reload();
    await expect(card(edited).getByText("Active", { exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test("a manager scores a waiting review and the employee sees the score", async ({ browser, request }) => {
  const stamp = Date.now();
  const period = `E2E ${stamp}`;
  const feedback = `E2E feedback ${stamp}`;
  const score = String(60 + (stamp % 40));
  const employee = await signInApi(request, "EMPLOYEE");
  await callApi(request, employee.token, "POST", "/performance/reviews/self", { type: "QUARTERLY", period });

  const managerCtx = await browser.newContext({ storageState: storageFor("MANAGER") });
  const page = await managerCtx.newPage();
  await page.goto("/performance");
  const scoreButton = page.getByRole("button", { name: `Score ${employee.name}, ${period}`, exact: true });
  await clickToShow(page.getByRole("button", { name: /^reviews/i }), scoreButton);
  await scoreButton.click();
  const dialog = page.getByRole("dialog", { name: `Score ${employee.name}` });
  await dialog.getByLabel(/^score/i).fill(score);
  await dialog.getByLabel("Comments").fill(feedback);
  await dialog.getByRole("button", { name: "Complete Review" }).click();
  await expect(dialog).toBeHidden();
  await expect(scoreButton).toHaveCount(0);

  await page.goto("/performance/reviews");
  const row = page.getByRole("row").filter({ hasText: period });
  await expect(row).toContainText(`${score}/100`);
  await expect(row).toContainText("COMPLETED");
  await managerCtx.close();

  const employeeCtx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
  const own = await employeeCtx.newPage();
  await own.goto("/performance");
  await clickToShow(own.getByRole("button", { name: /^reviews/i }), own.getByText(feedback));
  await expect(own.getByRole("row").filter({ hasText: `${score}/100` }).first()).toContainText("Completed");
  await employeeCtx.close();
});

test.describe("offboarding", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("a ticked exit task is still ticked after a reload", async ({ page, request }) => {
    const problems = watchProblems(page);
    const person = await createPerson(request, "Exit");
    const lastDay = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

    await page.goto("/onboarding/offboarding");
    const employee = page.locator('select[name="employeeId"]');
    await clickToShow(page.getByRole("button", { name: "New Offboarding" }), employee);
    await employee.selectOption(person.id);
    await page.locator('input[name="lastWorkingDay"]').fill(lastDay);
    await page.locator('select[name="reason"]').selectOption("Relocation");
    await page.getByRole("button", { name: "Initiate", exact: true }).click();

    const card = page.locator(".card-p").filter({ hasText: person.name });
    await expect(card).toContainText("Relocation");
    await expect(card).toContainText("0/4 tasks");

    const details = page.getByRole("dialog", { name: "Exit Details" });
    const openDetails = () => clickToShow(card.getByRole("button", { name: "Update Checklist" }), details);
    const assets = details.getByRole("checkbox", { name: /assets return/i });
    await openDetails();
    await expect(details).toContainText(person.name);
    await assets.click();
    await expect(assets).toBeChecked();
    await expect(card).toContainText("1/4 tasks"); // comes from the server, so the tick is saved

    await page.reload();
    await openDetails();
    await expect(assets).toBeChecked();
    await expect(details.getByRole("checkbox", { name: /exit interview/i })).not.toBeChecked();
    expect(problems).toEqual([]);
  });
});

test.describe("messages", () => {
  test("a private channel is seen only by the people added to it", async ({ browser, request }) => {
    const channel = `e2e-private-${Date.now()}`;
    const member = await signInApi(request, "EMPLOYEE");
    const ownerCtx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const memberCtx = await browser.newContext({ storageState: storageFor("EMPLOYEE") });
    const page = await ownerCtx.newPage();
    const memberPage = await memberCtx.newPage();
    const inSidebar = (p: typeof page) => p.locator("aside").getByRole("button").filter({ hasText: channel });

    await page.goto("/collaboration");
    const name = page.getByLabel("Channel Name");
    await clickToShow(page.getByRole("button", { name: /new channel|create first channel/i }).first(), name);
    await name.fill(channel);
    await page.getByRole("checkbox", { name: /private/i }).check();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(name).toBeHidden();

    await page.goto("/collaboration/messages");
    await expect(inSidebar(page).getByRole("img", { name: "Private channel" })).toBeVisible();
    await memberPage.goto("/collaboration/messages");
    await expect(memberPage.getByPlaceholder("Search people or channels...")).toBeVisible();
    await expect(inSidebar(memberPage)).toHaveCount(0);

    await clickToShow(inSidebar(page), page.getByText(`No messages in #${channel} yet`));
    await expect(page.getByText("Private channel", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Members", exact: true }).click();
    const members = page.getByRole("dialog", { name: `Members of #${channel}` });
    await members.getByRole("button", { name: "Add member" }).click();
    const picker = page.getByRole("dialog", { name: `Add to #${channel}` });
    await picker.getByPlaceholder("Search people...").fill(member.name);
    await picker.getByRole("button").filter({ hasText: member.name }).click();
    await expect(members.getByText(member.name, { exact: true })).toBeVisible();

    await memberPage.reload();
    await expect(inSidebar(memberPage).getByRole("img", { name: "Private channel" })).toBeVisible();
    await ownerCtx.close();
    await memberCtx.close();
  });

  test("older messages load without jumping to the bottom", async ({ browser, request }) => {
    const total = 55; // over one page of 50, under the limit of 60 a minute for one sign-in
    const tag = `E2E ${Date.now()}`;
    const text = (n: number) => `${tag} no ${String(n).padStart(2, "0")}`;
    const { token } = await signInApi(request, "SUPER_ADMIN");
    const channel = await callApi<{ id: string }>(request, token, "POST", "/collaboration/channels", { name: `e2e-history-${Date.now()}`, isPrivate: true });
    for (let n = 1; n <= total; n++) {
      await callApi(request, token, "POST", "/collaboration/messages", { channelId: channel.id, content: text(n) });
    }

    const ctx = await browser.newContext({ storageState: storageFor("SUPER_ADMIN") });
    const page = await ctx.newPage();
    const rows = page.locator("[data-message-row]").filter({ hasText: tag });
    const row = (n: number) => rows.filter({ hasText: text(n) });
    const top = async (n: number) => (await row(n).boundingBox())?.y ?? Number.NaN;

    await page.goto(`/collaboration/messages?channel=${channel.id}`);
    await expect(rows).toHaveCount(50);
    await expect(row(total)).toBeInViewport(); // opens at the newest message
    await expect(row(5)).toHaveCount(0);

    const loadOlder = page.getByRole("button", { name: "Load older messages" });
    await loadOlder.hover(); // scrolls up to it and waits until it stops moving
    await expect(row(6)).toBeInViewport();
    const before = await top(6);
    await loadOlder.click();
    await expect(rows).toHaveCount(total);
    await expect(row(1)).toHaveCount(1);
    await expect(loadOlder).toHaveCount(0);

    await page.waitForTimeout(1000); // a wrong jump to the bottom would be a smooth scroll
    await expect(row(total)).not.toBeInViewport();
    expect(Math.abs((await top(6)) - before)).toBeLessThan(60);
    await ctx.close();
  });
});

test("someone marked absent today can still clock in", async ({ browser, request }) => {
  const person = await createPerson(request, "Clock");
  const admin = await signInApi(request, "SUPER_ADMIN");
  // The company's day, which can differ from the day on this computer.
  const { day } = await callApi<{ day: string }>(request, person.token, "GET", "/attendance/me/today");
  await callApi(request, admin.token, "PATCH", "/attendance/status", { employeeId: person.id, date: day, status: "ABSENT" });

  const page = await pageAs(browser, person);
  await page.goto("/attendance");
  const status = page.getByRole("row").filter({ hasText: person.name }).getByRole("cell").last();
  await expect(status).toHaveText("Absent");
  await clickToShow(
    page.getByRole("button", { name: "Clock In", exact: true }),
    page.getByRole("button", { name: "Clock Out", exact: true }),
  );
  await expect(status).toHaveText(/^(Present|Late|Remote)$/);
  await page.reload();
  await expect(status).toHaveText(/^(Present|Late|Remote)$/);
  await page.context().close();
});

test.describe("AI chat", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  // Never sends anything: every question costs money.
  test("opens with a usable input", async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto("/ai");
    const input = page.getByLabel("Message to the AI assistant");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(send).toBeDisabled();
    await expect(async () => {
      await input.fill("E2E draft, not sent");
      await expect(send).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await input.fill("");
    await expect(send).toBeDisabled();
    expect(problems).toEqual([]);
  });
});
