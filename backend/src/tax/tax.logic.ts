import type { DeclarationStatus, TaxRegime, TaxSection } from '@prisma/client';
import { fyMonthIndex, fyOfMonth } from '../payroll/statutory/fy.logic';

type Money = number | { toString(): string };
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: Money | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/** How many times an employee may change their own regime in one financial year. */
export const REGIME_CHANGES_PER_FY = 1;

/**
 * The last day an employee may change regime for FY `fy`. The cutoff is MM-DD inside that FY:
 * April to December fall in `fy`, January to March in `fy + 1`.
 */
export function regimeCutoffDay(fy: number, cutoff: string): string {
  const month = Number(cutoff.slice(0, 2));
  return `${month >= 4 ? fy : fy + 1}-${cutoff}`;
}

export function canChangeRegime(today: string, fy: number, cutoff: string, changes: number): boolean {
  return changes < REGIME_CHANGES_PER_FY && today <= regimeCutoffDay(fy, cutoff);
}

/** Why an employee's own change is refused, or null when it is allowed. */
export function regimeChangeRefusal(today: string, fy: number, cutoff: string, changes: number): string | null {
  if (changes >= REGIME_CHANGES_PER_FY) return 'You have already changed your tax regime once this financial year; ask HR to change it';
  const last = regimeCutoffDay(fy, cutoff);
  if (today > last) return `The regime for this financial year could be changed until ${last}; ask HR to change it`;
  return null;
}

/** Prisma filter for payroll runs whose pay month falls in FY `fy`. */
export function fyRunFilter(fy: number) {
  return { OR: [{ year: fy, month: { gte: 4 } }, { year: fy + 1, month: { lte: 3 } }] };
}

/** Quarter of the financial year: April–June is 1, January–March is 4. */
export const fyQuarter = (month: number) => Math.floor(fyMonthIndex(month) / 3) + 1;

export type DeclarationRow = {
  id: string;
  fy: number;
  section: TaxSection;
  amount: Money;
  approvedAmount: Money | null;
  status: DeclarationStatus;
  description: string | null;
  metroCity: boolean | null;
  landlordPan: string | null;
  documentId: string | null;
  document?: { name: string } | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
};

export function toDeclaration(d: DeclarationRow) {
  return {
    id: d.id,
    fy: d.fy,
    section: d.section,
    amount: num(d.amount),
    approvedAmount: d.approvedAmount === null ? null : num(d.approvedAmount),
    status: d.status,
    description: d.description,
    metroCity: d.metroCity,
    landlordPan: d.landlordPan,
    documentId: d.documentId,
    documentName: d.document?.name ?? null,
    reviewNote: d.reviewNote,
    reviewedAt: d.reviewedAt,
    createdAt: d.createdAt,
  };
}

/** Only approved amounts count towards tax. */
export function approvedDeclarations(rows: readonly Pick<DeclarationRow, 'section' | 'status' | 'approvedAmount' | 'metroCity'>[]) {
  return rows
    .filter((d) => d.status === 'APPROVED' && num(d.approvedAmount) > 0)
    .map((d) => ({ section: d.section, amount: num(d.approvedAmount), metroCity: d.metroCity }));
}

export type PriorIncomeRow = { gross: Money; tds: Money; pf: Money; professionalTax: Money; note: string | null; updatedAt?: Date };

export function toPriorIncome(p: PriorIncomeRow | null) {
  if (!p) return null;
  return { gross: num(p.gross), tds: num(p.tds), pf: num(p.pf), professionalTax: num(p.professionalTax), note: p.note, updatedAt: p.updatedAt ?? null };
}

/** Rent fields belong to RENT_HRA only; anything else stores null so a section change can't leave them behind. */
export function rentFields(section: TaxSection, metroCity: boolean | null | undefined, landlordPan: string | null | undefined) {
  if (section !== 'RENT_HRA') return { metroCity: null, landlordPan: null };
  return { metroCity: metroCity ?? false, landlordPan: landlordPan ?? null };
}

/** The approved amount HR settles on: defaults to the full claim, never above it. */
export function settleApproved(claimed: number, approvedAmount: number | undefined): number {
  const amount = approvedAmount ?? claimed;
  if (amount > claimed) throw new RangeError('The approved amount cannot be more than the amount declared');
  return amount;
}

export type PayslipRow = {
  grossPay: Money;
  otherDeductions: Money;
  basicSalary: Money;
  hra: Money;
  taxDeduction: Money;
  pfDeduction: Money;
  esiDeduction: Money;
  professionalTax: Money;
  payrollRun: { year: number; month: number };
};

/** One line per paid month, in FY order. Gross for tax is pay after unpaid-leave deductions; basic and HRA likewise. */
export function form16Months(payslips: readonly PayslipRow[]) {
  return [...payslips]
    .map((p) => {
      const earnedShare = num(p.grossPay) > 0 ? (num(p.grossPay) - num(p.otherDeductions)) / num(p.grossPay) : 0;
      return {
        year: p.payrollRun.year,
        month: p.payrollRun.month,
        gross: num(p.grossPay) - num(p.otherDeductions),
        basic: round2(num(p.basicSalary) * earnedShare),
        hra: round2(num(p.hra) * earnedShare),
        tds: num(p.taxDeduction),
        pf: num(p.pfDeduction),
        esi: num(p.esiDeduction),
        professionalTax: num(p.professionalTax),
      };
    })
    .sort((a, b) => a.year * 100 + a.month - (b.year * 100 + b.month));
}

export type MonthLine = ReturnType<typeof form16Months>[number];

/** Year totals of the paid months plus pay HR entered for months run elsewhere. */
export function yearTotals(months: readonly MonthLine[], prior: ReturnType<typeof toPriorIncome>) {
  const sum = (pick: (m: MonthLine) => number) => months.reduce((s, m) => s + pick(m), 0);
  return {
    gross: sum((m) => m.gross) + (prior?.gross ?? 0),
    basic: sum((m) => m.basic),
    hra: sum((m) => m.hra),
    tds: sum((m) => m.tds) + (prior?.tds ?? 0),
    pf: sum((m) => m.pf) + (prior?.pf ?? 0),
    professionalTax: sum((m) => m.professionalTax) + (prior?.professionalTax ?? 0),
  };
}

/** TDS by quarter from this company's payslips (tax deducted elsewhere is not in any of our quarters). */
export function quarterTds(months: readonly Pick<MonthLine, 'month' | 'tds'>[]) {
  const out = [1, 2, 3, 4].map((q) => ({ q, tds: 0 }));
  for (const m of months) out[fyQuarter(m.month) - 1].tds += m.tds;
  return out;
}

/** The part of the financial year the person worked here. */
export function employmentPeriod(fyFirst: string, fyLast: string, startDate: string, endDate: string | null) {
  return { from: startDate > fyFirst ? startDate : fyFirst, to: endDate && endDate < fyLast ? endDate : fyLast };
}

export const regimeOf = (choice: { regime: TaxRegime } | null | undefined): TaxRegime => choice?.regime ?? 'NEW';

/**
 * The pay month an estimate projects from: this month, or the month after the latest payslip if that is later.
 * A future FY starts in April. Null when nothing is left to project (a past FY, every month paid, or the person
 * has left), so the estimate is the year's actual figures.
 */
export function estimateMonth(fy: number, today: string, paidMonths: readonly number[], endDate: string | null): { year: number; month: number } | null {
  const currentFy = fyOfMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
  if (fy < currentFy) return null;
  let index = fy > currentFy ? 0 : fyMonthIndex(Number(today.slice(5, 7)));
  for (const m of paidMonths) index = Math.max(index, fyMonthIndex(m) + 1);
  if (index > 11) return null;
  const month = ((index + 3) % 12) + 1;
  const year = month >= 4 ? fy : fy + 1;
  if (endDate && endDate < `${year}-${String(month).padStart(2, '0')}-01`) return null;
  return { year, month };
}

/** What a review stores. Throws RangeError with the reason when the review can't be accepted. */
export function reviewDecision(claimed: number, status: 'APPROVED' | 'REJECTED', approvedAmount: number | undefined, reviewNote: string | undefined) {
  const note = reviewNote?.trim() || null;
  if (status === 'APPROVED') return { approvedAmount: settleApproved(claimed, approvedAmount), note };
  if (!note) throw new RangeError('Say why the declaration is rejected');
  return { approvedAmount: null, note };
}
