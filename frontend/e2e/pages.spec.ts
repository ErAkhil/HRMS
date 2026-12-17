import fs from "node:fs";
import { test, expect, storageFor, watchProblems, type Role } from "./fixtures";

const ROUTES = [
  "/dashboard", "/dashboard/hr", "/dashboard/leadership", "/dashboard/manager",
  "/employees", "/employees/departments", "/employees/org-chart",
  "/attendance", "/attendance/reports", "/attendance/scheduling", "/attendance/schedules", "/attendance/corrections", "/attendance/absences", "/attendance/idle",
  "/leave", "/leave/approvals", "/leave/calendar", "/leave/holidays", "/leave/policies", "/leave/approval-chains", "/leave/delegations",
  "/payroll", "/payroll/payslips", "/payroll/reimbursements",
  "/performance", "/performance/analytics", "/performance/reviews",
  "/recruitment", "/recruitment/candidates", "/recruitment/jobs",
  "/learning", "/learning/courses", "/learning/certifications",
  "/onboarding", "/onboarding/offboarding",
  "/tasks", "/tasks/kanban", "/tasks/projects",
  "/collaboration", "/collaboration/messages", "/collaboration/meetings",
  "/calendar", "/reports", "/reports/analytics", "/reports/payroll",
  "/ai", "/profile", "/settings", "/pages/settings", "/upgrade",
  "/admin/users", "/admin/organizations", "/admin/workflows", "/admin/security", "/admin/audit", "/admin/emails", "/admin/activity",
];

// Hardcoded strings found by the static-data audit; seeing them rendered confirms fake data in the UI.
const FAKE_MARKERS = [
  "Employee of the Month", "Offsite", "Q1 Satisfaction", "Correlation coefficient", "Cutoff: 25th",
  "Processing not started", "POSH", "Fire Safety", "MacBook", "Q2 Performance",
  "Annual performance cycle", "Diversity data not yet configured",
];

const CRASH_TEXT = /Unhandled Runtime Error|Application error|Internal Server Error|This page could not be found|Something went wrong/i;

const ROLES: Role[] = ["SUPER_ADMIN", "MANAGER", "EMPLOYEE"];
const rows: Array<Record<string, unknown>> = [];

for (const role of ROLES) {
  test.describe(`${role} pages`, () => {
    test.use({ storageState: storageFor(role) });
    test.afterEach(async () => { await new Promise((r) => setTimeout(r, 1200)); });

    for (const route of ROUTES) {
      test(`${role} ${route}`, async ({ page }) => {
        const problems = watchProblems(page);
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
        const finalPath = new URL(page.url()).pathname;
        const body = (await page.locator("body").innerText().catch(() => "")) ?? "";
        const fakes = FAKE_MARKERS.filter((m) => body.includes(m));
        const crashed = CRASH_TEXT.test(body);
        await page.screenshot({ path: `e2e/.results/screens/${role}${route.replaceAll("/", "_")}.png`, fullPage: false, caret: "initial" });

        rows.push({ role, route, status: res?.status(), finalPath, redirected: finalPath !== route, crashed, fakes, problems: [...problems], textLength: body.length });

        expect.soft(res?.status() ?? 0, "document status").toBeLessThan(400);
        expect.soft(crashed, `error page rendered: ${body.match(CRASH_TEXT)?.[0]}`).toBe(false);
        expect.soft(problems, "runtime errors / 5xx").toEqual([]);
        if (!finalPath.startsWith("/login") && finalPath === route) {
          expect.soft(body.trim().length, "page has content").toBeGreaterThan(80);
        }
        expect.soft(fakes, "hardcoded fake content visible").toEqual([]);
      });
    }
  });
}

test.afterAll(() => {
  fs.mkdirSync("e2e/.results", { recursive: true });
  const file = "e2e/.results/page-matrix.json";
  const prev = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as unknown[]) : [];
  fs.writeFileSync(file, JSON.stringify([...prev, ...rows], null, 2));
});
