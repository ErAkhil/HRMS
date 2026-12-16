import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Approved work-from-home is not time off: exclude it wherever "on leave" is decided. */
export const TIME_OFF: Prisma.LeaveRequestWhereInput = { leaveType: { not: 'WORK_FROM_HOME' } };

/**
 * Requests this user may approve: HR and super admins for the whole org, managers for their direct reports.
 * Returns null when the user approves nothing.
 */
export function approvableBy(user: JwtPayload): Prisma.LeaveRequestWhereInput | null {
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return { employee: { orgId: user.orgId } };
  if (user.role === 'MANAGER' && user.employeeId) {
    return { employee: { orgId: user.orgId, managerId: user.employeeId } };
  }
  return null;
}
