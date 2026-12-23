import type { Locator, Page } from "@playwright/test";
import { test, expect, storageFor, watchProblems } from "./fixtures";
import { callApi, clickToShow, signInApi } from "./api";

// Covers the shared ModalDialog through two pages that use it.

const CASES = [
  { path: "/performance", opener: "Set New Goal", title: "Set New Goal", firstField: "Goal Title" },
  { path: "/recruitment/candidates", opener: "Add Candidate", title: "Add Candidate", firstField: "Position" },
];

async function openDialog(page: Page, { path, opener, title }: (typeof CASES)[number]) {
  await page.goto(path);
  const button = page.locator("main").getByRole("button", { name: opener, exact: true });
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  await clickToShow(button, dialog);
  return { button, dialog };
}

/** How far the dialog's middle is from the middle of the visible page, in pixels. */
const offCentre = (dialog: Locator) =>
  dialog.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    return Math.max(Math.abs(box.left + box.width / 2 - clientWidth / 2), Math.abs(box.top + box.height / 2 - clientHeight / 2));
  });

test.describe("shared dialog", () => {
  test.use({ storageState: storageFor("SUPER_ADMIN") });

  for (const item of CASES) {
    test(`${item.path}: centred, first field focused, Escape returns to the opener`, async ({ page }) => {
      const problems = watchProblems(page);
      const { button, dialog } = await openDialog(page, item);
      expect(await offCentre(dialog)).toBeLessThanOrEqual(2);
      await expect(dialog.getByLabel(item.firstField)).toBeFocused();

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();

      await button.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
      expect(problems).toEqual([]);
    });
  }

  test("a server error shows inside the dialog and keeps what was typed", async ({ page, request }) => {
    const { token } = await signInApi(request, "SUPER_ADMIN");
    const title = `E2E Closing ${Date.now()}`;
    const job = await callApi<{ id: string }>(request, token, "POST", "/recruitment/jobs", {
      title, department: "Engineering", location: "Remote", type: "Contract",
    });

    const { dialog } = await openDialog(page, CASES[1]);
    await dialog.getByLabel("Position").selectOption({ label: title });
    await dialog.getByLabel("Full Name").fill("E2E Late");
    await dialog.getByLabel("Email").fill("e2e.late@example.com");
    // Closed after the form was opened, so only the server knows.
    await callApi(request, token, "PATCH", `/recruitment/jobs/${job.id}`, { isActive: false });
    await dialog.getByRole("button", { name: "Add Candidate", exact: true }).click();

    await expect(dialog.getByRole("alert")).toContainText("This job is closed");
    await expect(dialog.getByLabel("Full Name")).toHaveValue("E2E Late");
  });

  test("the panel is dark in dark mode", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    const { dialog } = await openDialog(page, CASES[0]);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(dialog).toHaveCSS("background-color", "rgb(30, 41, 59)"); // dark-2
    await expect(dialog.getByRole("heading", { name: "Set New Goal" })).toHaveCSS("color", "rgb(255, 255, 255)");
  });
});
