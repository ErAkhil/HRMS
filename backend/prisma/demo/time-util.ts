import type { Plan } from "@prisma/client";
import { addDays, at, weekday } from "./context";
import type { TimeEmp, TimeOrg } from "./time-data";

// Same order as PLAN_RANK in src/plan/plan.service.ts, which can't be imported here without loading Nest and Redis.
const RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };
export const planAtLeast = (plan: Plan, min: Plan) => RANK[plan] >= RANK[min];

/** Writes rows in batches so a hosted database gets a few large inserts instead of thousands of small ones. */
export async function inChunks<T>(rows: T[], write: (chunk: T[]) => Promise<{ count: number }>, size = 1000): Promise<number> {
  let count = 0;
  for (let i = 0; i < rows.length; i += size) count += (await write(rows.slice(i, i + size))).count;
  return count;
}

export const isWorking = (t: TimeOrg, day: string) => t.workDays.includes(weekday(day)) && !t.offDays.has(day);

export function workingDays(t: TimeOrg, from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorking(t, d)) out.push(d);
  return out;
}

export const maxDay = (a: string, b: string) => (a > b ? a : b);
export const minDay = (a: string, b: string) => (a < b ? a : b);

/** The days this person can have attendance: from their first day (or history start) to their last day. */
export function employment(e: TimeEmp, historyStart: string) {
  return { from: maxDay(historyStart, e.startDay), to: e.endDay ?? "9999-12-31" };
}

/** An instant in India on `day`, never later than now, so nothing claims to have happened in the future. */
export function pastInstant(day: string, hhmm: string, now = new Date()) {
  const t = at(day, hhmm);
  return t > now ? new Date(now.getTime() - 60_000) : t;
}

export const hoursLater = (from: Date, hours: number, now = new Date()) => {
  const t = new Date(from.getTime() + hours * 3_600_000);
  return t > now ? new Date(now.getTime() - 60_000) : t;
};

/** Active users who may approve: an approving role and still active. */
export function isApprover(t: TimeOrg, userId: string | null | undefined) {
  const u = userId ? t.users.get(userId) : undefined;
  return !!u && u.role !== "EMPLOYEE";
}

export function managerUser(t: TimeOrg, e: TimeEmp) {
  const m = e.managerId ? t.byEmp.get(e.managerId) : undefined;
  return m && m.isActive && isApprover(t, m.userId) && m.userId !== e.userId ? m.userId : null;
}

export const adminUsers = (t: TimeOrg, except?: string) =>
  [...t.users.entries()].filter(([id, u]) => (u.role === "HR_ADMIN" || u.role === "SUPER_ADMIN") && id !== except).map(([id]) => id);

/** Who the app asks first: the manager, otherwise HR, otherwise a super admin (leave-approvals.service firstAsked). */
export function firstApprover(t: TimeOrg, e: TimeEmp): string | null {
  const manager = managerUser(t, e);
  if (manager) return manager;
  const admins = adminUsers(t, e.userId);
  return admins.find((id) => t.users.get(id)?.role === "HR_ADMIN") ?? admins[0] ?? null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
