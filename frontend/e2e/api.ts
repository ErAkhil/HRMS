import type { APIRequestContext, Browser, Locator } from "@playwright/test";
import { ACCOUNTS, expect, loginViaUi, type Role } from "./fixtures";

const API = process.env.E2E_API_URL ?? "http://localhost:3001/api/v1";
const PASSWORD = "E2e-Own#Pass2026";

type Method = "GET" | "POST" | "PATCH";
export type Person = { id: string; name: string; email: string; token: string };

/** Calls the backend directly, to prepare data a test needs. Fails the test on any error status. */
export async function callApi<T>(request: APIRequestContext, token: string | null, method: Method, path: string, data?: unknown): Promise<T> {
  const res = await request.fetch(`${API}${path}`, { method, data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  expect(res.ok(), `${method} ${path} -> ${res.status()} ${res.ok() ? "" : await res.text()}`).toBe(true);
  return await res.json() as T;
}

export async function signInApi(request: APIRequestContext, role: Role) {
  const { accessToken, user } = await callApi<{ accessToken: string; user: { name: string } }>(request, null, "POST", "/auth/login", ACCOUNTS[role]);
  return { token: accessToken, name: user.name };
}

/** A new person in the super admin's company with a password of their own, so no other spec depends on them. */
export async function createPerson(request: APIRequestContext, label: string, role: "HR_ADMIN" | "EMPLOYEE" = "EMPLOYEE"): Promise<Person> {
  const admin = await signInApi(request, "SUPER_ADMIN");
  const stamp = Date.now();
  const lastName = `${label}${stamp}`;
  const email = `e2e.${label.toLowerCase()}.${stamp}@${ACCOUNTS.SUPER_ADMIN.email.split("@")[1].toLowerCase()}`;
  const created = await callApi<{ id: string; tempPassword: string }>(request, admin.token, "POST", "/employees", {
    firstName: "E2E", lastName, email, title: "QA", startDate: new Date().toISOString().slice(0, 10), salary: 1000, role,
  });
  const login = await callApi<{ accessToken: string }>(request, null, "POST", "/auth/login", { email, password: created.tempPassword });
  const changed = await callApi<{ accessToken: string }>(request, login.accessToken, "POST", "/auth/change-password", {
    currentPassword: created.tempPassword, newPassword: PASSWORD,
  });
  return { id: created.id, name: `E2E ${lastName}`, email, token: changed.accessToken };
}

/** A signed-in page in its own browser context; close it with page.context().close(). */
export async function pageAs(browser: Browser, person: Person) {
  // A new context inherits the file's storageState, which would already be signed in as someone else.
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await loginViaUi(page, person.email, PASSWORD);
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  return page;
}

/** Clicks until the target shows: a click before React hydrates is lost. */
export async function clickToShow(button: Locator, target: Locator) {
  await expect(async () => {
    if (!(await target.isVisible())) await button.click({ timeout: 2000 });
    await expect(target).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}
