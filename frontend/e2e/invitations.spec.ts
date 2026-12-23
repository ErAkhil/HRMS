import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, expect, storageFor } from "./fixtures";
import { callApi, signInApi } from "./api";

// The email log keeps only subjects, so the link is read from the API's console log: without SMTP_HOST the
// API prints each email's text there (scripts/test-copy.sh writes it to .test-copy/api.log).
const API_LOG = process.env.E2E_API_LOG ?? resolve(process.cwd(), "../.test-copy/api.log");
const PASSWORD = "E2e-Invite#2026";

function latestInviteToken(email: string): string | null {
  const log = readFileSync(API_LOG, "utf8");
  const at = log.lastIndexOf(`invitation → ${email}`);
  if (at < 0) return null;
  return /\/invite\/([A-Za-z0-9_-]{43})/.exec(log.slice(at))?.[1] ?? null;
}

test.describe("team invitations", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  test("an admin invites someone from Users & Roles, who sets a password and lands on the dashboard; the link then stops working", async ({ page, browser, request }) => {
    const admin = await signInApi(request, "SUPER_ADMIN");
    const stamp = Date.now();
    const lastName = `Invitee${stamp}`;
    const domain = (process.env.E2E_SUPER_ADMIN_EMAIL ?? "admin@Monja.com").split("@")[1].toLowerCase();
    const email = `e2e.invite.${stamp}@${domain}`;
    await callApi(request, admin.token, "POST", "/employees", {
      firstName: "E2E", lastName, email, title: "QA", startDate: new Date().toISOString().slice(0, 10), salary: 1000, role: "EMPLOYEE",
    });

    await page.goto(`/admin/users?search=${encodeURIComponent(lastName)}`);
    const row = page.getByRole("row").filter({ hasText: email });
    await expect(row.getByText("Not invited")).toBeVisible();
    await row.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByText(`Invitation emailed to ${email}.`)).toBeVisible();
    await expect(row.getByText(/Invited · until/)).toBeVisible();

    let token: string | null = null;
    await expect.poll(() => (token = latestInviteToken(email)), { timeout: 15_000 }).not.toBeNull();

    const guest = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await guest.goto(`/invite/${token}`);
    await expect(guest.getByRole("heading", { name: /^Join / })).toBeVisible();
    await expect(guest.getByText(email)).toBeVisible();
    await guest.getByLabel("New password", { exact: true }).fill(PASSWORD);
    await guest.getByLabel("Confirm new password").fill(PASSWORD);
    await guest.getByRole("button", { name: /set password & join/i }).click();
    await expect(guest).toHaveURL(/\/dashboard/, { timeout: 60_000 });
    await guest.context().close();

    const again = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await again.goto(`/invite/${token}`);
    await expect(again.getByRole("heading", { name: /can't be used/i })).toBeVisible();
    await again.context().close();

    await page.reload();
    await expect(row.getByText("Joined")).toBeVisible();
  });

  test("a made-up link shows the friendly invalid page", async ({ browser }) => {
    const guest = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await guest.goto(`/invite/${"x".repeat(43)}`);
    await expect(guest.getByRole("heading", { name: /can't be used/i })).toBeVisible();
    await expect(guest.getByText(/ask your hr admin to resend/i)).toBeVisible();
    await guest.context().close();
  });
});
