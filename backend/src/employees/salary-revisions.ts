import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import { paidMonthRefusal, salaryOn, type Revision } from './salary-history.logic';

type Db = Pick<Prisma.TransactionClient, 'salaryRevision'>;
type WriteDb = Pick<Prisma.TransactionClient, 'salaryRevision' | 'payrollRun'>;

/** The first entry of someone's salary history, nested in the employee create so both are written together. */
export function firstRevision(orgId: string, annualSalary: number, startDate: Date, changedById?: string | null) {
  return { create: { orgId, annualSalary, effectiveFrom: toDate(toKey(startDate)), changedById: changedById ?? null } };
}

export async function loadRevisions(db: Db, employeeId: string): Promise<Revision[]> {
  const rows = await db.salaryRevision.findMany({ where: { employeeId }, select: { annualSalary: true, effectiveFrom: true } });
  return rows.map((r) => ({ annualSalary: Number(r.annualSalary), effectiveFrom: toKey(r.effectiveFrom) }));
}

type Current = { salary: number; startDate: DayKey };

/**
 * Records a salary from `effectiveFrom` (a second change on the same day replaces the first) and returns the salary
 * in force today, which the caller stores on the employee in the same transaction. Someone without any history yet
 * first gets their current salary from their start date, so a change dated ahead doesn't apply before its day.
 * A day inside a month payroll already ran is refused here, in the transaction, since those payslips can't be redone.
 */
export async function recordSalary(
  tx: WriteDb,
  change: { orgId: string; employeeId: string; annualSalary: number; effectiveFrom: DayKey; changedById: string },
  today: DayKey,
  current: Current,
) {
  const { orgId, employeeId, annualSalary, changedById } = change;
  const lastRun = await tx.payrollRun.findFirst({ where: { orgId }, orderBy: [{ year: 'desc' }, { month: 'desc' }], select: { month: true, year: true } });
  const paid = paidMonthRefusal(change.effectiveFrom, lastRun);
  if (paid) throw new BadRequestException(paid);
  const effectiveFrom = toDate(change.effectiveFrom);
  const known = await loadRevisions(tx, employeeId);
  if (!known.length && change.effectiveFrom !== current.startDate) {
    await tx.salaryRevision.create({ data: { orgId, employeeId, annualSalary: current.salary, effectiveFrom: toDate(current.startDate) } });
  }
  await tx.salaryRevision.upsert({
    where: { employeeId_effectiveFrom: { employeeId, effectiveFrom } },
    create: { orgId, employeeId, annualSalary, effectiveFrom, changedById },
    update: { annualSalary, changedById },
  });
  return salaryOn(await loadRevisions(tx, employeeId), today, current.salary);
}

type JobDb = {
  organization: { findMany(args: { select: { id: true; timezone: true } }): Promise<{ id: string; timezone: string }[]> };
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
};

/**
 * Moves Employee.salary to the revision in force on each company's today, so a change dated ahead takes effect on
 * its day. A missed run catches up, since it compares with the latest revision due rather than today's only.
 */
export async function applyDueSalaries(db: JobDb, now = new Date()) {
  let changed = 0;
  for (const org of await db.organization.findMany({ select: { id: true, timezone: true } })) {
    const today = todayIn(org.timezone, now);
    changed += await db.$executeRaw`
      UPDATE employees e SET salary = r."annualSalary", "updatedAt" = now()
      FROM (
        SELECT DISTINCT ON ("employeeId") "employeeId", "annualSalary" FROM salary_revisions
        WHERE "orgId" = ${org.id} AND "effectiveFrom" <= ${today}::date
        ORDER BY "employeeId", "effectiveFrom" DESC
      ) r
      WHERE e.id = r."employeeId" AND e."orgId" = ${org.id} AND e.salary <> r."annualSalary"`;
  }
  return changed;
}
