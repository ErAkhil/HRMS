import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Whose attendance this user manages: HR and super admins the whole org, managers their direct reports. */
export function manageableEmployees(user: JwtPayload): Prisma.EmployeeWhereInput | null {
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return { orgId: user.orgId };
  if (user.role === 'MANAGER' && user.employeeId) return { orgId: user.orgId, managerId: user.employeeId };
  return null;
}
