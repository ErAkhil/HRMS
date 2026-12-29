import { eachDay, toKey, type DayKey } from '../leave/leave-dates';
import { salaryOn, type Revision } from '../employees/salary-history.logic';

const HRA_RATE = 0.4;
const ALLOWANCE_RATE = 0.1;
const TAX_RATE = 0.1;
const PF_RATE = 0.12;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type PayDays = {
  /** Working days in the month. */
  working: number;
  /** Working days between joining and leaving. */
  employed: number;
  /** Approved unpaid leave on those days. */
  unpaid: number;
};

const FULL_MONTH: PayDays = { working: 1, employed: 1, unpaid: 0 };

/** The share of the month employed (joiners, leavers) and the share of that on unpaid leave. */
export function payShares(days: PayDays): { share: number; unpaidShare: number } {
  return {
    share: days.working > 0 ? days.employed / days.working : 1,
    unpaidShare: days.employed > 0 ? Math.min(1, days.unpaid / days.employed) : 0,
  };
}

/**
 * One month's pay from an employee's annual gross salary. HRA and allowances are parts of that
 * salary (40% and 10% of basic), not additions to it, so twelve full payslips add up to the annual figure.
 * Joiners and leavers earn the share of the month they were employed; unpaid leave is an "other" deduction.
 */
export function monthlyPay(annualSalary: number, days: PayDays = FULL_MONTH) {
  const { share, unpaidShare } = payShares(days);
  const grossPay = round2((annualSalary / 12) * share);
  const basic = grossPay / (1 + HRA_RATE + ALLOWANCE_RATE);
  const hra = round2(basic * HRA_RATE);
  const allowances = round2(basic * ALLOWANCE_RATE);
  const basicSalary = round2(grossPay - hra - allowances);
  const otherDeductions = round2(grossPay * unpaidShare);
  const taxDeduction = round2((grossPay - otherDeductions) * TAX_RATE);
  const pfDeduction = round2(basicSalary * (1 - unpaidShare) * PF_RATE);
  const netPay = round2(grossPay - taxDeduction - pfDeduction - otherDeductions);
  return { basicSalary, hra, allowances, grossPay, taxDeduction, pfDeduction, otherDeductions, netPay };
}

type UnpaidLeave = { startDate: Date; endDate: Date; halfDay: boolean };

/** Working and unpaid days for one employee, given the month's working days. */
export function payDays(workingDays: readonly DayKey[], employee: { startDate: Date; endDate: Date | null }, unpaidLeave: readonly UnpaidLeave[]): PayDays {
  const joined = toKey(employee.startDate);
  const left = employee.endDate ? toKey(employee.endDate) : null;
  const employed = new Set(workingDays.filter((d) => d >= joined && (!left || d <= left)));
  const unpaid = new Map<DayKey, number>();
  for (const l of unpaidLeave) {
    for (const day of eachDay(toKey(l.startDate), toKey(l.endDate))) {
      if (employed.has(day)) unpaid.set(day, Math.min(1, (unpaid.get(day) ?? 0) + (l.halfDay ? 0.5 : 1)));
    }
  }
  return { working: workingDays.length, employed: employed.size, unpaid: [...unpaid.values()].reduce((t, n) => t + n, 0) };
}

export type SalarySegment = { from: DayKey; to: DayKey; annualSalary: number };

/**
 * The annual salary to pay a month at, from the salary history. Each calendar day the person was employed counts at
 * the salary in force that day, so a raise on the 15th pays the rest of the month at the new rate:
 * (annual/12) × days at that rate / days employed, summed. monthlyPay() then applies the joining and leaving share
 * of working days. Without any history, `fallback` (Employee.salary) is used for the whole month.
 */
export function monthSalary(
  revisions: readonly Revision[],
  month: { first: DayKey; last: DayKey },
  employee: { startDate: Date; endDate: Date | null },
  fallback: number,
): { annualSalary: number; segments: SalarySegment[] } {
  const joined = toKey(employee.startDate);
  const left = employee.endDate ? toKey(employee.endDate) : month.last;
  const from = joined > month.first ? joined : month.first;
  const to = left < month.last ? left : month.last;
  if (from > to) return { annualSalary: salaryOn(revisions, month.first, fallback), segments: [] };
  const segments: SalarySegment[] = [];
  let weighted = 0;
  let days = 0;
  for (const day of eachDay(from, to)) {
    const annualSalary = salaryOn(revisions, day, fallback);
    const last = segments.at(-1);
    if (last && last.annualSalary === annualSalary) last.to = day;
    else segments.push({ from: day, to: day, annualSalary });
    weighted += annualSalary;
    days++;
  }
  // One rate is returned as is, so float sums never move an unchanged salary by a cent.
  return { annualSalary: segments.length === 1 ? segments[0].annualSalary : weighted / days, segments };
}

type Pay = Pick<ReturnType<typeof monthlyPay>, 'grossPay' | 'taxDeduction' | 'pfDeduction' | 'otherDeductions' | 'netPay'>
  & { esiDeduction?: number; professionalTax?: number };

export function payrollTotals(slips: Pay[]) {
  const sum = (pick: (p: Pay) => number) => round2(slips.reduce((t, p) => t + pick(p), 0));
  return {
    totalGross: sum((p) => p.grossPay),
    totalDeductions: sum((p) => p.taxDeduction + p.pfDeduction + (p.esiDeduction ?? 0) + (p.professionalTax ?? 0) + p.otherDeductions),
    totalNet: sum((p) => p.netPay),
  };
}
