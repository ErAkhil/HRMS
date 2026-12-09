import { test as setup, expect } from "@playwright/test";
import { ACCOUNTS, loginViaUi, storageFor, type Role } from "./fixtures";

for (const role of Object.keys(ACCOUNTS) as Role[]) {
  setup(`authenticate ${role}`, async ({ page }) => {
    await loginViaUi(page, ACCOUNTS[role].email, ACCOUNTS[role].password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
    await page.context().storageState({ path: storageFor(role) });
  });
}
