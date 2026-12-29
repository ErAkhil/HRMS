import type { PrismaClient } from "@prisma/client";
import { eachDay, toDate, toKey, weekday } from "../../src/leave/leave-dates";
import { earlierByEmployee, earlierSlipSelect, fyRunsWhere, statutoryInputs, statutorySelect } from "../../src/payroll/payroll-run.inputs";
import { settingsFrom } from "../../src/payroll/payroll-settings.logic";
import { monthSalary, payDays, payrollTotals } from "../../src/payroll/payroll.logic";
import { statutoryPay } from "../../src/payroll/statutory-pay.logic";
import { fyOfMonth } from "../../src/payroll/statutory/fy.logic";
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

/**
 * The same people, working days, salary history, unpaid leave and statutory inputs as PayrollService.runPayroll reads,
 * paid with the same engine. The company moved onto Monja in October, so April to September have no payslips here;
 * only joiners after April carry their earlier pay in as prior income.
 */
async function payFor(db: PrismaClient, orgId: string, year: number, month: number) {
  const { first, last } = monthBounds(year, month);
  const inMonth = { gte: toDate(first), lte: toDate(last) };
  const fy = fyOfMonth(year, month);
  const [org, employees, holidays, settingsRow] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { workDays: true } }),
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
        ...statutorySelect(fy),
      },
    }),
    db.holiday.findMany({ where: { orgId, optional: false, date: inMonth }, select: { date: true } }),
    db.payrollSettings.findUnique({ where: { orgId } }),
  ]);
  const settings = settingsFrom(settingsRow);
  const rows = await db.payslip.findMany({ where: { employeeId: { in: employees.map((e) => e.id) }, payrollRun: fyRunsWhere(orgId, fy) }, select: earlierSlipSelect });
  const earlier = earlierByEmployee(rows, month);
  const closed = new Set(holidays.map((h) => toKey(h.date)));
  const workingDays = [...eachDay(first, last)].filter((d) => org.workDays.includes(weekday(d)) && !closed.has(d));
  return employees.map((e) => {
    const revisions = e.salaryRevisions.map((r) => ({ annualSalary: Number(r.annualSalary), effectiveFrom: toKey(r.effectiveFrom) }));
    const { annualSalary, segments } = monthSalary(revisions, { first, last }, e, Number(e.salary));
    return {
      employeeId: e.id,
      ...statutoryPay({
        year, month, annualSalary, currentAnnualSalary: segments.at(-1)?.annualSalary ?? annualSalary,
        days: payDays(workingDays, e, e.leaveRequests), settings, earlier: earlier.get(e.id) ?? [], ...statutoryInputs(e),
      }),
    };
  });
}

/**
 * Runs and payslips for the paid months, as HR running payroll on the first working day after each month. Months run
 * in order so November sees October. A second run recomputes the demo runs in place (their payslips are demo_ ids);
 * a month HR ran themselves is left alone.
 */
export async function fillPayroll(db: PrismaClient, org: Org): Promise<{ runs: number; slips: number }> {
  let runs = 0;
  let slips = 0;
  for (const { year, month } of PAID_MONTHS) {
    const id = demoId("payroll", org.slug, year, month);
    const existing = await db.payrollRun.findUnique({ where: { orgId_month_year: { orgId: org.id, month, year } }, select: { id: true } });
    if (existing && existing.id !== id) continue;
    const pay = await payFor(db, org.id, year, month);
    if (!pay.length) continue;
    const nextFirst = addDays(monthBounds(year, month).last, 1);
    const processedAt = at(workdays(org, nextFirst, addDays(nextFirst, 10))[0] ?? nextFirst, "11:30");
    const totals = payrollTotals(pay);
    const slipData = pay;
    await db.$transaction([
      db.payrollRun.upsert({
        where: { id },
        create: { id, orgId: org.id, month, year, status: "PROCESSED", ...totals, processedAt, createdAt: processedAt, updatedAt: processedAt },
        update: totals,
      }),
      ...slipData.map((p) => {
        const { employeeId, ...amounts } = p;
        return db.payslip.upsert({
          where: { id: demoId("slip", org.slug, year, month, employeeId) },
          create: { id: demoId("slip", org.slug, year, month, employeeId), payrollRunId: id, employeeId, createdAt: processedAt, ...amounts },
          update: amounts,
        });
      }),
    ]);
    runs++;
    slips += slipData.length;
  }
  return { runs, slips };
}
