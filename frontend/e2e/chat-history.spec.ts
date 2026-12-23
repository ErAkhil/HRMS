import { test, expect, watchProblems } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, signInApi, type Person } from "./api";

const MESSAGES = 60;
const marker = `hist${Date.now()}`;
const text = (n: number) => `${marker} ${String(n).padStart(2, "0")}`;
const people: Person[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  // Own accounts, so the 60-a-minute send limit and the chats belong to this spec alone.
  people.push(await createPerson(request, "ChatA"), await createPerson(request, "ChatB"));
});

test.afterAll(async ({ request }) => {
  const admin = await signInApi(request, "SUPER_ADMIN");
  for (const { id } of people) await callApi(request, admin.token, "PATCH", `/employees/${id}/deactivate`);
});

test("a channel shows the newest messages and loads older ones down to the first, without duplicates", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const [author] = people;
  const channel = await callApi<{ id: string; name: string }>(request, author.token, "POST", "/collaboration/channels", { name: marker });
  for (let n = 1; n <= MESSAGES; n++) {
    await callApi(request, author.token, "POST", "/collaboration/messages", { channelId: channel.id, content: text(n) });
  }

  const page = await pageAs(browser, author);
  const problems = watchProblems(page);
  await page.goto(`/collaboration/messages?channel=${channel.id}`);
  const rows = page.locator("[data-message-row]").filter({ hasText: marker });
  await expect(rows.getByText(text(MESSAGES), { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(rows).toHaveCount(50);
  await expect(rows.getByText(text(10), { exact: true })).toHaveCount(0);

  const older = page.getByRole("button", { name: "Load older messages" });
  while (await older.isVisible()) {
    const before = await rows.count();
    await older.click();
    await expect(rows).not.toHaveCount(before);
  }
  await expect(rows.getByText(text(1), { exact: true })).toBeVisible();
  // The message that was on top before loading stays in view instead of jumping away.
  await expect(rows.getByText(text(11), { exact: true })).toBeInViewport();

  const shown = (await rows.allTextContents()).map((t) => new RegExp(`${marker} \\d{2}`).exec(t)?.[0]);
  expect(shown).toEqual(Array.from({ length: MESSAGES }, (_, i) => text(i + 1)));
  expect(problems).toEqual([]);
  await page.context().close();
});

test("a direct message to a colleague reaches them live", async ({ browser }) => {
  test.setTimeout(180_000);
  const [sender, receiver] = people;
  const receiverPage = await pageAs(browser, receiver);
  await receiverPage.goto("/collaboration/messages");
  await expect(receiverPage.getByRole("main").getByText("Direct Messages")).toBeVisible({ timeout: 30_000 });

  const page = await pageAs(browser, sender);
  const problems = watchProblems(page);
  await page.goto("/collaboration/messages");
  const picker = page.getByRole("dialog", { name: "New direct message" });
  await clickToShow(page.getByRole("button", { name: "New direct message" }), picker);
  await picker.getByPlaceholder("Search people...").fill(receiver.name);
  await picker.getByRole("button", { name: new RegExp(receiver.name) }).click();
  await expect(picker).toBeHidden();

  const content = `${marker} hello`;
  const composer = page.getByPlaceholder(`Message ${receiver.name}…`);
  await composer.fill(content);
  await composer.press("Enter");
  await expect(page.locator("[data-message-row]").getByText(content, { exact: true })).toBeVisible();

  // The receiver had the page open before the chat existed: it must appear without a reload.
  const convo = receiverPage.getByRole("button", { name: new RegExp(sender.name) });
  await expect(convo).toContainText(content, { timeout: 30_000 });
  await convo.click();
  await expect(receiverPage.locator("[data-message-row]").getByText(content, { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
  await receiverPage.context().close();
  await page.context().close();
});
