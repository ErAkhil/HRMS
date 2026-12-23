import type { Prisma } from '@prisma/client';

/** Someone who left can't stay head of a department. Call it in the transaction that deactivates them. */
export function clearDepartmentHeads(tx: Pick<Prisma.TransactionClient, 'department'>, orgId: string, employeeIds: string[]) {
  return tx.department.updateMany({ where: { orgId, headId: { in: employeeIds } }, data: { headId: null } });
}
