import type { Browser, Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { callApi, clickToShow, createPerson, pageAs, type Person } from "./api";

test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const people: Record<"caller" | "callee" | "third", { person: Person; page: Page }> = {} as never;

async function openMessages(browser: Browser, person: Person) {
  const page = await pageAs(browser, person);
  await page.context().grantPermissions(["microphone", "camera"]);
  await page.goto("/collaboration/messages");
  // While the page streams in, the box is briefly there twice.
  await expect(page.getByPlaceholder("Search people or channels...")).toHaveCount(1);
  return { person, page };
}

const incoming = (page: Page) => page.getByRole("dialog", { name: /^incoming (audio|video) call$/i });
const inCall = (page: Page) => page.getByRole("dialog", { name: /^call with /i });
const hangUp = (page: Page) => inCall(page).getByRole("button", { name: "End call" }).click();

/** Calls again when nothing rings: the other browser's socket may not have been connected yet. */
async function ring(caller: Page, type: "Audio call" | "Video call", ...ringing: Page[]) {
  await expect(async () => {
    if (await inCall(caller).isVisible()) await hangUp(caller);
    await caller.getByRole("button", { name: type }).click({ timeout: 2000 });
    for (const page of ringing) await expect(incoming(page)).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 45_000 });
  await expect(inCall(caller)).toContainText("Calling…");
}

async function openDm(page: Page, name: string) {
  const search = page.getByPlaceholder("Search people or channels...");
  const heading = page.getByText("Direct message", { exact: true });
  await expect(async () => {
    await search.fill("");
    await search.fill(name);
    await page.locator("aside").getByRole("button").filter({ hasText: name }).click({ timeout: 3000 });
    await expect(heading).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 30_000 });
  await search.fill("");
}

/** The other person's sound is arriving and being played. */
async function expectPlaying(player: Locator) {
  const state = () => player.evaluate((el: HTMLMediaElement) => {
    const audio = (el.srcObject as MediaStream | null)?.getAudioTracks()[0];
    return { live: audio?.readyState === "live" && !audio.muted, paused: el.paused, time: el.currentTime };
  });
  await expect.poll(state, { timeout: 30_000 }).toMatchObject({ live: true, paused: false });
  const { time } = await state();
  await expect.poll(async () => (await state()).time).toBeGreaterThan(time);
}

/** Frames only count once they have crossed the connection and been decoded. */
async function expectFrames(video: Locator) {
  const frames = () => video.evaluate((el: HTMLVideoElement) => el.getVideoPlaybackQuality().totalVideoFrames);
  await expect.poll(frames, { timeout: 30_000 }).toBeGreaterThan(0);
  const before = await frames();
  await expect.poll(frames).toBeGreaterThan(before);
}

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(240_000);
  // Everyone has to exist first: the page loads its list of people once.
  const created = {
    caller: await createPerson(request, "Caller"),
    callee: await createPerson(request, "Callee"),
    third: await createPerson(request, "Third"),
  };
  for (const key of ["caller", "callee", "third"] as const) people[key] = await openMessages(browser, created[key]);
});

test.afterAll(async () => {
  for (const { page } of Object.values(people)) await page.context().close();
});

test("a direct video call carries sound and picture both ways, and hanging up closes it for both", async () => {
  const { caller, callee } = people;
  await openDm(caller.page, callee.person.name);
  await ring(caller.page, "Video call", callee.page);
  await expect(incoming(callee.page)).toContainText(caller.person.name);
  await incoming(callee.page).getByRole("button", { name: "Accept" }).click();

  for (const [page, other] of [[caller.page, callee.person.name], [callee.page, caller.person.name]] as const) {
    await expect(inCall(page)).toContainText("In call");
    const remote = page.locator(`video[aria-label="${other}"]`);
    await expectPlaying(remote);
    await expectFrames(remote);
    await expectFrames(page.locator("video:not([aria-label])"));
  }

  await hangUp(callee.page);
  await expect(inCall(callee.page)).toBeHidden();
  await expect(inCall(caller.page)).toBeHidden();
});

test("a direct audio call plays on both sides, and the caller can hang up", async () => {
  const { caller, callee } = people;
  await openDm(caller.page, callee.person.name);
  await ring(caller.page, "Audio call", callee.page);
  await incoming(callee.page).getByRole("button", { name: "Accept" }).click();
  for (const { page } of [caller, callee]) await expectPlaying(inCall(page).locator("audio"));
  await hangUp(caller.page);
  await expect(inCall(caller.page)).toBeHidden();
  await expect(inCall(callee.page)).toBeHidden();
});

test("declining a direct call tells the caller", async () => {
  const { caller, callee } = people;
  await openDm(caller.page, callee.person.name);
  await ring(caller.page, "Audio call", callee.page);
  await incoming(callee.page).getByRole("button", { name: "Decline" }).click();
  await expect(caller.page.getByText("Call declined.")).toBeVisible();
  await expect(inCall(caller.page)).toBeHidden();
  await expect(incoming(callee.page)).toBeHidden();
});

test("a channel call goes to the first person who answers and survives a decline", async ({ request }) => {
  test.setTimeout(150_000);
  const { caller, callee, third } = people;
  const { token } = caller.person;
  const name = `e2e-call-${Date.now()}`;
  const channel = await callApi<{ id: string }>(request, token, "POST", "/collaboration/channels", { name, isPrivate: true });
  const users = await callApi<{ userId: string; name: string }[]>(request, token, "GET", "/dm/users");
  for (const { person } of [callee, third]) {
    const userId = users.find((u) => u.name === person.name)?.userId;
    await callApi(request, token, "POST", `/collaboration/channels/${channel.id}/participants`, { userId });
  }
  await caller.page.goto(`/collaboration/messages?channel=${channel.id}`);
  await clickToShow(
    caller.page.locator("aside").getByRole("button").filter({ hasText: name }),
    caller.page.getByText("Private channel", { exact: true }),
  );

  await ring(caller.page, "Audio call", callee.page, third.page);
  await incoming(callee.page).getByRole("button", { name: "Accept" }).click();
  await expect(incoming(third.page)).toBeHidden();
  for (const { page } of [caller, callee]) await expectPlaying(inCall(page).locator("audio"));
  await hangUp(callee.page);
  await expect(inCall(caller.page)).toBeHidden();

  await ring(caller.page, "Audio call", callee.page, third.page);
  await incoming(third.page).getByRole("button", { name: "Decline" }).click();
  await expect(incoming(third.page)).toBeHidden();
  await incoming(callee.page).getByRole("button", { name: "Accept" }).click();
  await expectPlaying(inCall(caller.page).locator("audio"));
  await hangUp(caller.page);
  await expect(inCall(callee.page)).toBeHidden();
});
