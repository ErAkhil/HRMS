import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { clearDepartmentHeads } from '../employees/department-heads';
import { lastDayOnDeactivation } from '../employees/leaving.logic';
import { reassignReports, type Reassignment } from '../employees/reassign-reports';
import { todayIn } from '../leave/leave-dates';

/**
 * Switches off admins who never signed in, when someone else is named instead: the invitation may have gone to a
 * stranger, who could still open it and run the company. Inside the caller's transaction.
 */
export async function retireWaitingAdmins(tx: Prisma.TransactionClient, orgId: string, userIds: string[]): Promise<Reassignment[]> {
  if (!userIds.length) return [];
  // lastLoginAt again, because signing in doesn't wait for the company's lock.
  const off = await tx.user.updateMany({
    where: { id: { in: userIds }, orgId, role: 'HR_ADMIN', lastLoginAt: null },
    data: { isActive: false, tokenVersion: { increment: 1 } },
  });
  if (off.count !== userIds.length) throw new ConflictException('The HR admin has just signed in. Reload the page.');
  await tx.invitation.updateMany({ where: { userId: { in: userIds }, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });

  const employees = await tx.employee.findMany({
    where: { userId: { in: userIds }, orgId },
    select: { id: true, firstName: true, lastName: true, managerId: true, endDate: true },
  });
  const leaving = employees.map((e) => e.id);
  await clearDepartmentHeads(tx, orgId, leaving);
  const { timezone } = await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
  const moves: Reassignment[] = [];
  for (const employee of employees) {
    const moved = await reassignReports(tx, orgId, employee, undefined, leaving);
    if (moved) moves.push(moved);
    await tx.employee.update({ where: { id: employee.id }, data: { isActive: false, ...lastDayOnDeactivation(employee.endDate, todayIn(timezone)) } });
  }
  return moves;
}
