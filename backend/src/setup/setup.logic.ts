import type { UserRole } from '@prisma/client';

export const ADMIN_ROLES: UserRole[] = ['HR_ADMIN', 'SUPER_ADMIN'];
export const MIN_DEPARTMENTS = 2;
export const MIN_EMPLOYEES = 3;
const DISMISSED_KEY = 'setupDismissed';

export type SetupCounts = {
  hrEmailSet: boolean;
  departments: number;
  /** Active employees who are not HR or super admins. */
  employees: number;
  /** Of those, how many have no manager. */
  unmanaged: number;
  /** Leave policies HR has saved; until then the built-in defaults apply. */
  leavePolicies: number;
  holidaysThisYear: number;
  /** Active people other than the caller who have signed in at least once. */
  othersSignedIn: number;
};

export type SetupStep = { key: string; title: string; done: boolean; href: string };

export type SetupProgress = { steps: SetupStep[]; doneCount: number; total: number; dismissed: boolean };

export function setupSteps(c: SetupCounts): SetupStep[] {
  return [
    { key: 'company', title: 'Set your work week, time zone and HR email', done: c.hrEmailSet, href: '/pages/settings' },
    { key: 'departments', title: `Create at least ${MIN_DEPARTMENTS} departments`, done: c.departments >= MIN_DEPARTMENTS, href: '/employees/departments' },
    { key: 'employees', title: `Add at least ${MIN_EMPLOYEES} employees`, done: c.employees >= MIN_EMPLOYEES, href: '/employees' },
    // One person, the head of the company, may have no manager.
    { key: 'managers', title: 'Give every employee a manager', done: c.employees > 0 && c.unmanaged <= 1, href: '/employees' },
    { key: 'leavePolicies', title: 'Review your leave policies', done: c.leavePolicies > 0, href: '/leave/policies' },
    { key: 'holidays', title: "Add this year's holidays", done: c.holidaysThisYear > 0, href: '/leave/holidays' },
    { key: 'signIn', title: 'Get a colleague to sign in', done: c.othersSignedIn > 0, href: '/admin/users' },
  ];
}

export function setupProgress(counts: SetupCounts, dismissed: boolean): SetupProgress {
  const steps = setupSteps(counts);
  return { steps, doneCount: steps.filter((s) => s.done).length, total: steps.length, dismissed };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function isSetupDismissed(preferences: unknown): boolean {
  return asRecord(preferences)[DISMISSED_KEY] === true;
}

/** Sets the flag and keeps every other preference the user has saved. */
export function withSetupDismissed(preferences: unknown, dismissed: boolean): Record<string, unknown> {
  return { ...asRecord(preferences), [DISMISSED_KEY]: dismissed };
}
