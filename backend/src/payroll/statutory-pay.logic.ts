import type { DayKey } from '../leave/leave-dates';
import { payShares, type PayDays } from './payroll.logic';
import {
  codeWages, esi, esiCovered, esiPeriodStart, pfWage, professionalTax, providentFund, salaryStructure,
  type PtLocation, type StatutorySettings,
} from './statutory/contributions.logic';
import { monthlyTds, yearlyTax, type Declared, type TaxBreakdown } from './statutory/income-tax.logic';
import { fyMonthIndex, fyOfMonth, monthsLeftInFy, remainingMonths } from './statutory/fy.logic';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** A payslip from earlier in the same financial year. `statutory` = run by statutory payroll (taxRegime set). */
export type EarlierSlip = {
  year: number; month: number; grossPay: number; otherDeductions: number; basicSalary: number; hra: number;
  pfDeduction: number; professionalTax: number; taxDeduction: number; esiDeduction: number; statutory: boolean;
};

export type PriorTotals = { gross: number; tds: number; pf: number; professionalTax: number };

export type StatutoryPayInput = {
  year: number;
  month: number;
  /** Annual salary to pay this month at (from monthSalary(): weighted across a mid-month raise). */
  annualSalary: number;
  /** Annual salary in force at the end of the month, used for the months still to come. */
  currentAnnualSalary: number;
  days: PayDays;
  endDate: DayKey | null;
  settings: StatutorySettings;
  location: PtLocation | null;
  regime: 'NEW' | 'OLD';
  declarations: Declared[];
  earlier: EarlierSlip[];
  prior: PriorTotals | null;
};

export type TaxDetail = {
  fy: number;
  regime: 'NEW' | 'OLD';
  pfWage: number;
  esiCovered: boolean;
  paidBefore: { gross: number; tds: number };
  thisMonthGross: number;
  monthlyGross: number;
  futureMonths: number;
  monthsLeft: number;
  projected: { gross: number; basic: number; hra: number; employeePf: number; professionalTax: number };
  breakdown: TaxBreakdown;
  /** TDS the spread asked for; the payslip deducts less only when pay after other deductions cannot cover it. */
  tdsDue: number;
  /** Calendar days for the filings (ECR NCP days, ESI days): employed and paid are the pay shares of the month. */
  days: { calendar: number; employed: number; paid: number; ncp: number };
};

/** Eligibility is on the full month's wages, so a joiner's part month does not bring them under ESI. */
function esiThisMonth(fullMonth: number, month: number, s: StatutorySettings, sameFy: readonly EarlierSlip[]): boolean {
  const inPeriod = sameFy
    .filter((e) => e.statutory && esiPeriodStart(e.month) === esiPeriodStart(month))
    .sort((a, b) => fyMonthIndex(a.month) - fyMonthIndex(b.month));
  return esiCovered(codeWages(fullMonth, salaryStructure(fullMonth, s).basic), s, inPeriod);
}

const sum = <T>(list: readonly T[], pick: (t: T) => number) => list.reduce((t, x) => t + pick(x), 0);

/**
 * One month's statutory payslip. Joiners, leavers and unpaid leave work as in monthlyPay(): gross is the employed
 * share of the month and unpaid leave is an "other" deduction; PF, ESI and professional tax are on what is earned.
 * Income tax is the year's tax on projected income (earlier months + this month + the rest of the year at today's
 * rate) less tax already deducted, spread over the months left.
 */
export function statutoryPay(input: StatutoryPayInput) {
  const { year, month, settings: s } = input;
  const { share, unpaidShare } = payShares(input.days);
  const grossPay = round2((input.annualSalary / 12) * share);
  const { basic, hra, allowances } = salaryStructure(grossPay, s);
  const otherDeductions = round2(grossPay * unpaidShare);
  const earned = round2(grossPay - otherDeductions);
  const earnedBasic = round2(basic * (1 - unpaidShare));

  const wage = pfWage(codeWages(earned, earnedBasic), s);
  const pf = providentFund(wage);

  const sameFy = input.earlier.filter((e) => fyOfMonth(e.year, e.month) === fyOfMonth(year, month) && fyMonthIndex(e.month) < fyMonthIndex(month));
  const covered = esiThisMonth(input.annualSalary / 12, month, s, sameFy);
  const esiAmount = esi(earned, covered);
  const pt = earned > 0 ? professionalTax(input.location, month) : 0;

  const future = remainingMonths(year, month, input.endDate);
  const monthlyGross = round2(input.currentAnnualSalary / 12);
  const futureStructure = salaryStructure(monthlyGross, s);
  const futurePf = providentFund(pfWage(codeWages(monthlyGross, futureStructure.basic), s)).employee;
  const earnedShare = (e: EarlierSlip) => (e.grossPay > 0 ? (e.grossPay - e.otherDeductions) / e.grossPay : 0);
  const prior = input.prior ?? { gross: 0, tds: 0, pf: 0, professionalTax: 0 };

  const paidBeforeGross = round2(sum(sameFy, (e) => e.grossPay - e.otherDeductions) + prior.gross);
  const projected = {
    gross: round2(paidBeforeGross + earned + monthlyGross * future.length),
    basic: round2(sum(sameFy, (e) => e.basicSalary * earnedShare(e)) + earnedBasic + futureStructure.basic * future.length),
    hra: round2(sum(sameFy, (e) => e.hra * earnedShare(e)) + hra * (1 - unpaidShare) + futureStructure.hra * future.length),
    employeePf: round2(sum(sameFy, (e) => e.pfDeduction) + prior.pf + pf.employee + futurePf * future.length),
    professionalTax: round2(sum(sameFy, (e) => e.professionalTax) + prior.professionalTax + pt
      + sum(future, (m) => professionalTax(input.location, m.month))),
  };
  const breakdown = yearlyTax({
    regime: input.regime, annualGross: projected.gross, annualBasic: projected.basic, annualHra: projected.hra,
    annualEmployeePf: projected.employeePf, annualProfessionalTax: projected.professionalTax, declarations: input.declarations,
  });
  const tdsPaid = round2(sum(sameFy, (e) => e.taxDeduction) + prior.tds);
  const monthsLeft = monthsLeftInFy(year, month, input.endDate);
  const tdsDue = monthlyTds(breakdown.totalTax, tdsPaid, monthsLeft);
  const taxDeduction = Math.min(tdsDue, Math.max(0, Math.floor(earned - pf.employee - esiAmount.employee - pt)));

  const calendar = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const employedDays = Math.round(calendar * share);
  const paidDays = Math.round(employedDays * (1 - unpaidShare));
  const taxDetail: TaxDetail = {
    fy: fyOfMonth(year, month), regime: input.regime, pfWage: wage, esiCovered: covered,
    paidBefore: { gross: paidBeforeGross, tds: tdsPaid }, thisMonthGross: earned, monthlyGross,
    futureMonths: future.length, monthsLeft, projected, breakdown, tdsDue,
    days: { calendar, employed: employedDays, paid: paidDays, ncp: employedDays - paidDays },
  };
  return {
    basicSalary: basic, hra, allowances, grossPay,
    taxDeduction, pfDeduction: pf.employee, otherDeductions,
    esiDeduction: esiAmount.employee, professionalTax: pt,
    pfEmployer: pf.employerEpf, epsEmployer: pf.employerEps, esiEmployer: esiAmount.employer,
    taxRegime: input.regime, taxDetail,
    netPay: round2(earned - taxDeduction - pf.employee - esiAmount.employee - pt),
  };
}

export type StatutoryPay = ReturnType<typeof statutoryPay>;
