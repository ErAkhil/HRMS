import type { Prisma, ProjectStatus, TimesheetStatus } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { taskListScope } from './task-summary.logic';

type Caller = Pick<JwtPayload, 'orgId' | 'role' | 'employeeId'>;

/**
 * Tasks a user may change: never more than they may see (taskListScope), so a manager can't edit, finish or delete
 * a task in another team or an HR admin's private one by guessing its id.
 */
export function taskWriteScope(user: Caller, taskId: string): Prisma.TaskWhereInput | null {
  const visible = taskListScope(user);
  return visible ? { AND: [visible, { id: taskId }] } : null;
}

/** Inside that reach, an employee edits only tasks they created or are assigned, and deletes only ones they created. */
export function taskWriteProblem(
  user: Caller,
  task: { createdById: string; assigneeId: string | null },
  action: 'edit' | 'delete',
): string | null {
  if (user.role !== 'EMPLOYEE') return null;
  const isCreator = !!user.employeeId && task.createdById === user.employeeId;
  const isAssignee = !!user.employeeId && task.assigneeId === user.employeeId;
  const allowed = action === 'delete' ? isCreator : isCreator || isAssignee;
  return allowed ? null : `You cannot ${action} this task`;
}

/**
 * Active people this user may give a task to: HR and super admins anyone in the company, a manager themselves and
 * their direct reports, an employee only themselves. Null means nobody.
 */
export function assignableEmployees(user: Caller): Prisma.EmployeeWhereInput | null {
  const base = { orgId: user.orgId, isActive: true };
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return base;
  if (!user.employeeId) return null;
  if (user.role === 'MANAGER') return { ...base, OR: [{ id: user.employeeId }, { managerId: user.employeeId }] };
  return { ...base, id: user.employeeId };
}

/** Only managers and HR move a task to another person or project after it exists. */
export const mayReassignTasks = (user: Caller) => user.role !== 'EMPLOYEE';

/** Projects that still take new tasks and hours. */
export const OPEN_PROJECT_STATUSES: ProjectStatus[] = ['ACTIVE', 'ON_HOLD'];

/** Weeks whose hours are already with a manager or signed off; a task they point at can't be deleted. */
export const LOCKED_TIMESHEET_STATUSES: TimesheetStatus[] = ['SUBMITTED', 'APPROVED'];

/** Dates as YYYY-MM-DD (or ISO) strings; null clears one. */
export function projectDatesProblem(startDate?: string | null, dueDate?: string | null): string | null {
  if (!startDate || !dueDate) return null;
  return dueDate.slice(0, 10) < startDate.slice(0, 10) ? 'The due date cannot be before the start date' : null;
}

/** Why this user can't give a task to this person, or null. A person from another company is never passed in. */
export function assigneeProblem(user: Caller, person: { id: string; isActive: boolean; managerId: string | null }): string | null {
  if (!person.isActive) return 'This person is no longer active, so they cannot be given tasks';
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return null;
  if (person.id === user.employeeId) return null;
  if (user.role === 'MANAGER' && user.employeeId && person.managerId === user.employeeId) return null;
  return user.role === 'MANAGER'
    ? 'You can assign tasks only to yourself and your direct reports'
    : 'You can assign tasks only to yourself';
}
