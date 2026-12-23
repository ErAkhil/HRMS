import type { Prisma, UserRole } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { OWNER_ACCOUNT } from '../auth/owner-account';
import { manageableEmployees } from '../attendance/attendance-scope';

const OFFBOARDABLE_ROLES: Partial<Record<UserRole, UserRole[]>> = {
  SUPER_ADMIN: ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE'],
  HR_ADMIN: ['HR_ADMIN', 'MANAGER', 'EMPLOYEE'],
  MANAGER: ['MANAGER', 'EMPLOYEE'],
};

/** Who this user may offboard: people they manage, never themselves or someone with a higher role. */
export function offboardableEmployees(user: JwtPayload): Prisma.EmployeeWhereInput | null {
  const scope = manageableEmployees(user);
  const roles = OFFBOARDABLE_ROLES[user.role];
  if (!scope || !roles) return null;
  return { ...scope, user: { role: { in: roles } }, NOT: [{ user: OWNER_ACCOUNT }, ...(user.employeeId ? [{ id: user.employeeId }] : [])] };
}
