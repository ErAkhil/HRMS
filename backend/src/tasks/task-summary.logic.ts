import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toDate, type DayKey } from '../leave/leave-dates';

const COMPANY_WIDE_ROLES = new Set(['HR_ADMIN', 'SUPER_ADMIN']);

/**
 * Tasks counted in a user's summary; null means none (a non-HR account with no employee record owns no tasks).
 * Narrower than taskListScope on purpose for managers: GET /tasks/summary feeds only the AI chat, which presents
 * a non-HR answer as "the user's own tasks" (frontend/src/app/api/ai/chat/route.ts). Counting their reports' tasks
 * too would mislabel them. Change both together if the summary is ever shown next to the board.
 */
export function taskSummaryScope(user: Pick<JwtPayload, 'orgId' | 'role' | 'employeeId'>): Prisma.TaskWhereInput | null {
  if (COMPANY_WIDE_ROLES.has(user.role)) return { orgId: user.orgId };
  if (!user.employeeId) return null;
  return { orgId: user.orgId, OR: [{ assigneeId: user.employeeId }, { createdById: user.employeeId }] };
}

/**
 * Tasks a user may list (board and lists): HR and super admins the whole company; managers their own plus those
 * assigned to their direct reports; employees only their own. Null means none.
 */
export function taskListScope(user: Pick<JwtPayload, 'orgId' | 'role' | 'employeeId'>): Prisma.TaskWhereInput | null {
  if (COMPANY_WIDE_ROLES.has(user.role)) return { orgId: user.orgId };
  if (!user.employeeId) return null;
  const own: Prisma.TaskWhereInput[] = [{ assigneeId: user.employeeId }, { createdById: user.employeeId }];
  if (user.role === 'MANAGER') own.push({ assignee: { managerId: user.employeeId } });
  return { orgId: user.orgId, OR: own };
}

export const WORKLOAD_SHOWN = 8;

export type WorkloadCount = { assigneeId: string | null; status: string; _count: { _all: number } };

/**
 * Per-person totals from task counts grouped by assignee and status, busiest first (ties by id, so the order is
 * stable). The card shows only the first few, so the caller also returns how many people have tasks at all.
 */
export function rankWorkload(rows: WorkloadCount[]) {
  const byPerson = new Map<string, { id: string; tasks: number; done: number }>();
  for (const row of rows) {
    if (!row.assigneeId) continue;
    const person = byPerson.get(row.assigneeId) ?? { id: row.assigneeId, tasks: 0, done: 0 };
    person.tasks += row._count._all;
    if (row.status === 'DONE') person.done += row._count._all;
    byPerson.set(row.assigneeId, person);
  }
  return [...byPerson.values()].sort((a, b) => b.tasks - a.tasks || a.id.localeCompare(b.id));
}

/** Pending means not done yet: TODO, IN_PROGRESS and IN_REVIEW. */
export const PENDING_TASK: Prisma.TaskWhereInput = { status: { not: 'DONE' } };

/** A task is late from the day after its due date, so one due today is not overdue. */
export const dueBefore = (today: DayKey) => ({ dueDate: { lt: toDate(today) } }) satisfies Prisma.TaskWhereInput;

export const isOverdue = (task: { status: string; dueDate: Date | null }, today: DayKey) =>
  task.status !== 'DONE' && task.dueDate !== null && task.dueDate < toDate(today);
