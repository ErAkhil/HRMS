import type { Prisma, TaxRegime, TaxSection } from '@prisma/client';
import type { DayKey } from '../leave/leave-dates';
import type { EarlierSlip, PriorTotals } from './statutory-pay.logic';
import type { Declared } from './statutory/income-tax.logic';
import type { PtLocation } from './statutory/contributions.logic';
import { fyMonthIndex } from './statutory/fy.logic';

type Amount = Prisma.Decimal | number;

/** What runPayroll reads for each employee besides pay and leave, for the financial year `fy`. */
export function statutorySelect(fy: number) {
  return {
    officeLocation: { select: { ptMonthly: true, ptFebruary: true } },
    taxRegimeChoices: { where: { fy }, select: { regime: true } },
    taxDeclarations: { where: { fy, status: 'APPROVED' as const }, select: { section: true, amount: true, approvedAmount: true, metroCity: true } },
    priorIncomes: { where: { fy }, select: { gross: true, tds: true, pf: true, professionalTax: true } },
  };
}

/** Payslips of this company's runs in the financial year (the run's own month and later are dropped later). */
export function fyRunsWhere(orgId: string, fy: number): Prisma.PayrollRunWhereInput {
  return { orgId, OR: [{ year: fy, month: { gte: 4 } }, { year: fy + 1, month: { lte: 3 } }] };
}

export const earlierSlipSelect = {
  employeeId: true, grossPay: true, otherDeductions: true, basicSalary: true, hra: true, pfDeduction: true,
  professionalTax: true, taxDeduction: true, esiDeduction: true, taxRegime: true,
  payrollRun: { select: { year: true, month: true } },
} as const;

type EarlierRow = {
  employeeId: string; grossPay: Amount; otherDeductions: Amount; basicSalary: Amount; hra: Amount; pfDeduction: Amount;
  professionalTax: Amount; taxDeduction: Amount; esiDeduction: Amount; taxRegime: TaxRegime | null;
  payrollRun: { year: number; month: number };
};

/** Earlier payslips by employee, only months before `month` of the same financial year. */
export function earlierByEmployee(rows: readonly EarlierRow[], month: number): Map<string, EarlierSlip[]> {
  const map = new Map<string, EarlierSlip[]>();
  for (const r of rows) {
    if (fyMonthIndex(r.payrollRun.month) >= fyMonthIndex(month)) continue;
    const list = map.get(r.employeeId) ?? [];
    list.push({
      year: r.payrollRun.year, month: r.payrollRun.month, grossPay: Number(r.grossPay), otherDeductions: Number(r.otherDeductions),
      basicSalary: Number(r.basicSalary), hra: Number(r.hra), pfDeduction: Number(r.pfDeduction),
      professionalTax: Number(r.professionalTax), taxDeduction: Number(r.taxDeduction), esiDeduction: Number(r.esiDeduction),
      statutory: r.taxRegime !== null,
    });
    map.set(r.employeeId, list);
  }
  return map;
}

type StatutoryRows = {
  endDate: Date | null;
  officeLocation: { ptMonthly: Amount; ptFebruary: Amount | null } | null;
  taxRegimeChoices: { regime: TaxRegime }[];
  taxDeclarations: { section: TaxSection; amount: Amount; approvedAmount: Amount | null; metroCity: boolean | null }[];
  priorIncomes: { gross: Amount; tds: Amount; pf: Amount; professionalTax: Amount }[];
};

/** An employee's regime (none chosen = NEW), approved declarations, office and prior income as engine inputs. */
export function statutoryInputs(e: StatutoryRows): {
  regime: 'NEW' | 'OLD'; declarations: Declared[]; location: PtLocation | null; prior: PriorTotals | null; endDate: DayKey | null;
} {
  const loc = e.officeLocation;
  const prior = e.priorIncomes[0];
  return {
    regime: e.taxRegimeChoices[0]?.regime ?? 'NEW',
    declarations: e.taxDeclarations.map((d) => ({ section: d.section, amount: Number(d.approvedAmount ?? d.amount), metroCity: d.metroCity })),
    location: loc ? { ptMonthly: Number(loc.ptMonthly), ptFebruary: loc.ptFebruary === null ? null : Number(loc.ptFebruary) } : null,
    prior: prior ? { gross: Number(prior.gross), tds: Number(prior.tds), pf: Number(prior.pf), professionalTax: Number(prior.professionalTax) } : null,
    endDate: e.endDate ? e.endDate.toISOString().slice(0, 10) : null,
  };
}
