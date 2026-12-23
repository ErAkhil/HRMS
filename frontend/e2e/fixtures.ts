import { test as base, expect, type Page } from "@playwright/test";

export type Role = "SUPER_ADMIN" | "MANAGER" | "EMPLOYEE";

// Defaults match backend/prisma/seed.ts; override with env vars for other datasets.
export const ACCOUNTS: Record<Role, { email: string; password: string }> = {
  SUPER_ADMIN: { email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "admin@Monja.com", password: process.env.E2E_PASSWORD ?? "password123" },
  MANAGER: { email: process.env.E2E_MANAGER_EMAIL ?? "james.williams@Monja.com", password: process.env.E2E_PASSWORD ?? "password123" },
  EMPLOYEE: { email: process.env.E2E_EMPLOYEE_EMAIL ?? "sarah.mitchell@Monja.com", password: process.env.E2E_PASSWORD ?? "password123" },
};

export const storageFor = (role: Role) => `e2e/.auth/${role}.json`;

export async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByPlaceholder("you@company.com").fill(email);
  await page.getByPlaceholder("••••••••").fill(password);
  await page.locator('button[type="submit"]').click();
}

/** Collects runtime problems on a page: uncaught errors, console errors and 5xx responses. */
export function watchProblems(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.split("\n")[0]}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Dev-only noise that says nothing about app correctness.
    if (/Download the React DevTools|Fast Refresh|\[HMR\]|favicon/i.test(t)) return;
    // A navigation cancels the session check that was in flight; the next page checks again.
    if (/Failed to fetch\. Read more at https:\/\/errors\.authjs\.dev#autherror/.test(t)) return;
    problems.push(`console: ${t.slice(0, 200)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return problems;
}

export { base as test, expect };
