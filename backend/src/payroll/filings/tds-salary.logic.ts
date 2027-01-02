import type { TaxRegime } from '@prisma/client';
import {
  approvedDeclarations, employmentPeriod, form16Months, regimeOf, toPriorIncome, yearTotals,
  type DeclarationRow, type PayslipRow, type PriorIncomeRow,
} from '../../tax/tax.logic';
import { yearlyTax } from '../statutory/income-tax.logic';
import { fyRange } from '../statutory/fy.logic';
import type { DayKey } from '../../leave/leave-dates';
import { csv, ddmmyyyy, money, PAN_PATTERN, round2, type FilingFile, type Warning } from './filing-common.logic';
import { returnFileName } from './tds-return.logic';

export type SalaryPerson = {
  employeeCode: string; name: string; pan: string | null; startDate: DayKey; endDate: DayKey | null;
  payslips: readonly PayslipRow[];
  prior: PriorIncomeRow | null;
  declarations: readonly Pick<DeclarationRow, 'section' | 'status' | 'approvedAmount' | 'metroCity'>[];
  regime: { regime: TaxRegime } | null;
};

/**
 * The year's figures as Form 16 works them out (tax module helpers and the payroll tax engine): tax on what was
 * actually paid this year here plus the earlier employer's pay HR entered, under the regime chosen.
 */
export function salaryFigures(fy: number, p: SalaryPerson) {
  const months = form16Months(p.payslips);
  const prior = toPriorIncome(p.prior);
  const totals = yearTotals(months, prior);
  const regime = regimeOf(p.regime);
  const b = yearlyTax({
    regime, annualGross: totals.gross, annualBasic: totals.basic, annualHra: totals.hra,
    annualEmployeePf: totals.pf, annualProfessionalTax: totals.professionalTax, declarations: approvedDeclarations(p.declarations),
  });
  const { first, last } = fyRange(fy);
  const period = employmentPeriod(first, last, p.startDate, p.endDate);
  const tdsHere = round2(months.reduce((t, m) => t + m.tds, 0));
  const tdsBefore = prior?.tds ?? 0;
  return {
    period, regime,
    gross: round2(totals.gross - (prior?.gross ?? 0)), previousIncome: prior?.gross ?? 0,
    hraExemption: b.hraExemption, standardDeduction: b.standardDeduction, professionalTax: b.professionalTax,
    grossTotalIncome: Math.max(0, b.grossSalary - b.hraExemption - b.standardDeduction - b.professionalTax),
    chapterVIA: b.deductions.reduce((t, d) => t + d.allowed, 0),
    taxableIncome: b.taxableIncome, tax: b.taxOnIncome, rebate: b.rebate, surcharge: b.surcharge, cess: b.cess, totalTax: b.totalTax,
    tdsHere, tdsBefore, totalTds: round2(tdsHere + tdsBefore), shortfall: round2(b.totalTax - tdsHere - tdsBefore),
  };
}

const HEADER = [
  'PAN', 'Name', 'Category', 'From', 'To', 'Opted out of new regime', 'Gross salary', 'HRA exemption', 'Standard deduction',
  'Professional tax', 'Previous employer income', 'Gross total income', 'Chapter VI-A deductions', 'Taxable income', 'Tax',
  'Rebate 87A', 'Surcharge', 'Cess', 'Total tax', 'TDS this employer', 'TDS previous employer', 'Total TDS', 'Shortfall (+) / excess (-)',
];

/** Annexure II (fourth quarter only): one row per person paid in the year. */
export function salaryFile(fy: number, people: readonly SalaryPerson[], summaryWarnings: readonly Warning[]): FilingFile {
  const warnings: Warning[] = [...summaryWarnings, {
    employeeCode: '', name: '',
    issue: 'Category is G for everyone: date of birth and gender are not stored, so set senior citizens in the RPU',
  }];
  const rows: (string | number)[][] = [];
  for (const p of people) {
    if (!p.pan || !PAN_PATTERN.test(p.pan)) {
      if (!summaryWarnings.some((w) => w.employeeCode === p.employeeCode)) {
        warnings.push({ employeeCode: p.employeeCode, name: p.name, issue: 'No valid PAN: left out of the salary details' });
      }
      continue;
    }
    const f = salaryFigures(fy, p);
    rows.push([
      p.pan, p.name, 'G', ddmmyyyy(f.period.from), ddmmyyyy(f.period.to), f.regime === 'OLD' ? 'Y' : 'N',
      ...[f.gross, f.hraExemption, f.standardDeduction, f.professionalTax, f.previousIncome, f.grossTotalIncome, f.chapterVIA,
        f.taxableIncome, f.tax, f.rebate, f.surcharge, f.cess, f.totalTax, f.tdsHere, f.tdsBefore, f.totalTds, f.shortfall].map(money),
    ]);
  }
  return { fileName: returnFileName(fy, 4, 'salary'), content: csv(HEADER, rows), rows: rows.length, warnings };
}
