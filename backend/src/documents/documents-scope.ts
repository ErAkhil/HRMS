import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** HR and super admins look after every person's papers in their own company. */
export const isHr = (user: JwtPayload) => user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

/**
 * Documents this user may open: HR every document in the company; anyone else their own plus the company's.
 * Managers get no reach into their reports' papers, which hold ID and bank details.
 */
export function readableDocuments(user: JwtPayload): Prisma.EmployeeDocumentWhereInput {
  if (isHr(user)) return { orgId: user.orgId };
  return {
    orgId: user.orgId,
    OR: [{ employeeId: null }, ...(user.employeeId ? [{ employeeId: user.employeeId }] : [])],
  };
}
