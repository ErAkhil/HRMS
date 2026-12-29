import type { PrismaClient } from "@prisma/client";
import { eachDay, toDate, toKey, weekday } from "../../src/leave/leave-dates";
import { monthSalary, monthlyPay, payDays, payrollTotals } from "../../src/payroll/payroll.logic";
import { addDays, at, demoId, workdays, type Org } from "./context";

/**
 * October and November are paid. December is left unrun: the app only creates PROCESSED runs (there is no draft
 * step), and a December run would block HR from running the month themselves at month end.
 */
export const PAID_MONTHS = [{ year: 2026, month: 10 }, { year: 2026, month: 11 }] as const;

const monthBounds = (year: number, month: number) => ({
  first: `${year}-${String(month).padStart(2, "0")}-01`,
  last: toKey(new Date(Date.UTC(year, month, 0))),
});

/** The same people, working days, salary history and unpaid leave as PayrollService.runPayroll reads. */
async function payFor(db: PrismaClient, orgId: string, year: number, month: number) {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { workDays: true } });
  const { first, last } = monthBounds(year, month);
  const inMonth = { gte: toDate(first), lte: toDate(last) };
  const [employees, holidays] = await Promise.all([
    db.employee.findMany({
      where: {
        orgId,
        startDate: { lte: inMonth.lte },
        OR: [{ isActive: true, endDate: null }, { endDate: { gte: inMonth.gte } }],
      },
      select: {
        id: true, salary: true, startDate: true, endDate: true,
        salaryRevisions: { select: { annualSalary: true, effectiveFrom: true } },
        leaveRequests: {
          where: { status: "APPROVED", leaveType: "UNPAID", startDate: { lte: inMonth.lte }, endDate: { gte: inMonth.gte } },
          select: { startDate: true, endDate: true, halfDay: true },
        },
      },
    }),
    db.holiday.findMany({ where: { orgId, optional: false, date: inMonth }, select: { date: true } }),
  ]);
  const closed = new Set(holidays.map((h) => toKey(h.date)));
  const workingDays = [...eachDay(first, last)].filter((d) => org.workDays.includes(weekday(d)) && !closed.has(d));
  return employees.map((e) => {
    const revisions = e.salaryRevisions.map((r) => ({ annualSalary: Number(r.annualSalary), effectiveFrom: toKey(r.effectiveFrom) }));
    const { annualSalary } = monthSalary(revisions, { first, last }, e, Number(e.salary));
    return { employeeId: e.id, ...monthlyPay(annualSalary, payDays(workingDays, e, e.leaveRequests)) };
  });
}

/** Runs and payslips for the paid months, as HR running payroll on the first working day after each month. */
export async function fillPayroll(db: PrismaClient, org: Org): Promise<{ runs: number; slips: number }> {
  const done = await db.payrollRun.findMany({
    where: { orgId: org.id, OR: PAID_MONTHS.map(({ year, month }) => ({ year, month })) },
    select: { year: true, month: true },
  });
  let runs = 0;
  let slips = 0;
  for (const { year, month } of PAID_MONTHS) {
    if (done.some((d) => d.year === year && d.month === month)) continue;
    const pay = await payFor(db, org.id, year, month);
    if (!pay.length) continue;
    const nextFirst = addDays(monthBounds(year, month).last, 1);
    const processedAt = at(workdays(org, nextFirst, addDays(nextFirst, 10))[0] ?? nextFirst, "11:30");
    const id = demoId("payroll", org.slug, year, month);
    const [, created] = await db.$transaction([
      db.payrollRun.createMany({
        data: [{ id, orgId: org.id, month, year, status: "PROCESSED", ...payrollTotals(pay), processedAt, createdAt: processedAt, updatedAt: processedAt }],
        skipDuplicates: true,
      }),
      db.payslip.createMany({
        data: pay.map((p) => ({ id: demoId("slip", org.slug, year, month, p.employeeId), payrollRunId: id, createdAt: processedAt, ...p })),
        skipDuplicates: true,
      }),
    ]);
    runs++;
    slips += created.count;
  }
  return { runs, slips };
}
