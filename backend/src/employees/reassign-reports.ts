import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { MAX_CHAIN } from './manager.logic';
import { checkManager, fullName, type ManagerName } from './manager-check';

type Db = Pick<Prisma.TransactionClient, 'employee' | '$executeRaw'>;
type Name = { firstName: string; lastName: string };

export type Departing = Name & { id: string; managerId: string | null };

export type Reassignment = {
  departing: Departing;
  reports: (Name & { id: string })[];
  manager: ManagerName | null;
  /** True when nobody chose: the default rule decided. */
  automatic: boolean;
};

/**
 * Where reports go when nobody chose: to the departing person's own manager, or nowhere when that manager is gone,
 * leaving too, in another company or refused by the usual checks. Someone leaving in the same batch is skipped
 * upwards, so reports don't land on a manager switched off in the same moment.
 */
async function defaultManager(tx: Db, orgId: string, departing: Departing, reportIds: string[], leaving: ReadonlySet<string>) {
  let target = departing.managerId;
  for (let step = 0; target && leaving.has(target) && step < MAX_CHAIN; step++) {
    target = (await tx.employee.findFirst({ where: { id: target, orgId }, select: { managerId: true } }))?.managerId ?? null;
  }
  if (!target || leaving.has(target)) return null;
  try {
    return await checkManager(tx, orgId, reportIds, target);
  } catch (err) {
    if (err instanceof BadRequestException) return null;
    throw err;
  }
}

/**
 * Moves the active direct reports of someone being deactivated, inside the caller's transaction. `reassignTo` is a
 * person (checked like any manager change; a refusal is passed on), null for no manager, or left out for the default
 * rule. `leaving` lists everyone deactivated together; they are neither moved nor chosen as anyone's new manager.
 * Returns null when the person had no active reports.
 */
export async function reassignReports(
  tx: Db,
  orgId: string,
  departing: Departing,
  reassignTo?: string | null,
  leaving: readonly string[] = [departing.id],
): Promise<Reassignment | null> {
  const gone = new Set([departing.id, ...leaving]);
  if (reassignTo && gone.has(reassignTo)) throw new BadRequestException('Pick someone who is staying as the new manager');
  const reports = await tx.employee.findMany({
    where: { orgId, managerId: departing.id, isActive: true, id: { notIn: [...gone] } },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!reports.length) return null;
  const ids = reports.map((r) => r.id);
  const automatic = reassignTo === undefined;
  const manager = automatic
    ? await defaultManager(tx, orgId, departing, ids, gone)
    : await checkManager(tx, orgId, ids, reassignTo);
  await tx.employee.updateMany({ where: { id: { in: ids }, orgId }, data: { managerId: manager?.id ?? null } });
  return { departing, reports, manager, automatic };
}

/**
 * Someone switched back on may still report to a manager who left while they were away (reassignReports() moves
 * only active reports). The same default rule applies: the nearest active manager up that chain, else nobody.
 * Returns null when their manager is still active or they had none; otherwise the change, already saved.
 */
export async function managerOnReturn(tx: Db, orgId: string, returning: Departing): Promise<{ from: string; manager: ManagerName | null } | null> {
  if (!returning.managerId) return null;
  let target: string | null = returning.managerId;
  for (let step = 0; target && step < MAX_CHAIN; step++) {
    const row: { isActive: boolean; managerId: string | null } | null =
      await tx.employee.findFirst({ where: { id: target, orgId }, select: { isActive: true, managerId: true } });
    if (row?.isActive) break;
    target = row?.managerId ?? null;
  }
  if (target === returning.managerId) return null;
  let manager: ManagerName | null = null;
  if (target && target !== returning.id) {
    try {
      manager = await checkManager(tx, orgId, [returning.id], target);
    } catch (err) {
      if (!(err instanceof BadRequestException)) throw err;
    }
  }
  await tx.employee.updateMany({ where: { id: returning.id, orgId }, data: { managerId: manager?.id ?? null } });
  return { from: returning.managerId, manager };
}

/** The audit entry for a reassignment, for AuditService.log. */
export function reassignmentAudit(r: Reassignment, ipAddress?: string) {
  const why = r.automatic ? `Automatically, because ${fullName(r.departing)} left` : `${fullName(r.departing)} was deactivated`;
  return {
    action: 'employee.manager_changed',
    resource: `Reports of ${fullName(r.departing)}`,
    details: `${why}. Reports to ${fullName(r.manager)}: ${r.reports.map(fullName).join(', ')}`,
    ipAddress,
  };
}

/** Who an audit entry names when a scheduled job, not a person, made the change. */
export function systemActor(orgId: string): JwtPayload {
  return { sub: 'system', email: 'system (scheduled job)', role: 'SUPER_ADMIN', orgId, orgName: '', plan: 'BASIC', employeeId: null, tv: 0 };
}
