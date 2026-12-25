import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { manageableEmployees } from '../attendance/attendance-scope';
import { taskListScope } from '../tasks/task-summary.logic';

export type ReportsReach = {
  scope: 'company' | 'team';
  /** Active people the counts cover. */
  people: Prisma.EmployeeWhereInput;
  /** Tasks the counts cover: never more than the caller's task board. */
  tasks: Prisma.TaskWhereInput;
};

/**
 * What the workforce report counts: HR and super admins the whole company, a manager their direct reports and
 * the tasks on their board. Null for anyone else (the route is closed to employees anyway).
 */
export function reportsReach(user: JwtPayload): ReportsReach | null {
  const people = manageableEmployees(user);
  const tasks = taskListScope(user);
  if (!people || !tasks) return null;
  const scope = user.role === 'MANAGER' ? 'team' : 'company';
  return { scope, people: { ...people, isActive: true }, tasks };
}
