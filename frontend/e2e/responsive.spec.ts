import { test, expect, storageFor } from "./fixtures";

const PAGES = ["/dashboard", "/leave", "/attendance", "/payroll/payslips", "/tasks", "/performance", "/collaboration/messages", "/profile"];

test.describe("mobile layout (Pixel 7)", () => {
  test.use({ storageState: storageFor("EMPLOYEE") });

  for (const route of PAGES) {
    test(`${route} has no horizontal overflow`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle").catch(() => {});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await page.screenshot({ path: `e2e/.results/screens/mobile${route.replaceAll("/", "_")}.png`, caret: "initial" });
      expect(overflow, `page is ${overflow}px wider than the viewport`).toBeLessThanOrEqual(1);
    });
  }

  test("navigation is reachable on mobile", async ({ page, viewport }) => {
    test.skip((viewport?.width ?? 0) >= 850, "the sidebar is permanently visible on desktop widths");
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle").catch(() => {});
    const nav = page.getByRole("navigation", { name: /sidebar navigation/i });
    await expect(nav).toBeHidden();
    // A click before hydration is a no-op, so retry; but the button toggles, so only click while the menu is
    // still closed, or a slow open followed by another click would close it again.
    await expect(async () => {
      if (await nav.isHidden()) await page.getByRole("button", { name: /toggle sidebar/i }).click();
      await expect(nav).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  });
});
