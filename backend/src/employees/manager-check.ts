import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { chainRefusal, managerRefusal } from './manager.logic';

type Db = Pick<Prisma.TransactionClient, 'employee' | '$executeRaw'>;

export type ManagerName = { id: string; firstName: string; lastName: string };

export const MANAGER = { id: true, firstName: true, lastName: true } satisfies Prisma.EmployeeSelect;

export const fullName = (person: { firstName: string; lastName: string } | null | undefined) =>
  person ? `${person.firstName} ${person.lastName}` : 'no manager';

/**
 * Checks that every one of `employeeIds` may report to `managerId` and returns the manager, or null when the manager
 * is being removed. Run it inside the transaction that writes the change: it takes a company-wide lock first, so two
 * changes saved at once can't each pass the loop check and together close a loop.
 */
export async function checkManager(
  tx: Db,
  orgId: string,
  employeeIds: readonly string[],
  managerId: string | null,
): Promise<ManagerName | null> {
  if (managerId === null) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'managers:' + orgId}))`;
  const manager = await tx.employee.findFirst({
    where: { id: managerId, orgId },
    select: { id: true, firstName: true, lastName: true, isActive: true },
  });
  const refusal = managerRefusal(employeeIds, manager);
  if (refusal || !manager) throw new BadRequestException(refusal);
  const loop = await chainRefusal(managerId, employeeIds, async (id) =>
    (await tx.employee.findFirst({ where: { id, orgId }, select: { managerId: true } }))?.managerId ?? null);
  if (loop) throw new BadRequestException(loop);
  return { id: manager.id, firstName: manager.firstName, lastName: manager.lastName };
}
