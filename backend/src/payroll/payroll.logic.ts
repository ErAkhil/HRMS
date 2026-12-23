import { eachDay, toKey, type DayKey } from '../leave/leave-dates';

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

/**
 * One month's pay from an employee's annual gross salary. HRA and allowances are parts of that
 * salary (40% and 10% of basic), not additions to it, so twelve full payslips add up to the annual figure.
 * Joiners and leavers earn the share of the month they were employed; unpaid leave is an "other" deduction.
 */
export function monthlyPay(annualSalary: number, days: PayDays = FULL_MONTH) {
  const share = days.working > 0 ? days.employed / days.working : 1;
  const unpaidShare = days.employed > 0 ? Math.min(1, days.unpaid / days.employed) : 0;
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

type Pay = ReturnType<typeof monthlyPay>;

export function payrollTotals(slips: Pay[]) {
  const sum = (pick: (p: Pay) => number) => round2(slips.reduce((t, p) => t + pick(p), 0));
  return {
    totalGross: sum((p) => p.grossPay),
    totalDeductions: sum((p) => p.taxDeduction + p.pfDeduction + p.otherDeductions),
    totalNet: sum((p) => p.netPay),
  };
}
