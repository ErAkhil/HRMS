import {
  csv, ddmmyyyy, money, monthEnd, monthName, PAN_PATTERN, round2, type FilingFile, type Warning,
} from './filing-common.logic';
import type { TdsChallan } from './tds-challan.logic';

export const TAN_PATTERN = /^[A-Z]{4}\d{5}[A-Z]$/;

export type Deductor = { name: string; tan: string | null; pan: string | null; address: string | null };

/** One payslip's TDS: `paid` is pay after unpaid-leave deductions. */
export type TdsLine = {
  year: number; month: number; employeeId: string; employeeCode: string; name: string; pan: string | null; paid: number; tds: number;
};

export type QuarterMonth = { month: number; year: number; runId: string | null; tds: number; people: number; challan: TdsChallan | null };

/** The three salary months of a quarter of FY `fy`: Q1 is April to June, Q4 January to March of the next year. */
export function quarterMonths(fy: number, quarter: number): { year: number; month: number }[] {
  return [0, 1, 2].map((i) => {
    const month = (((quarter - 1) * 3 + i + 3) % 12) + 1;
    return { year: month >= 4 ? fy : fy + 1, month };
  });
}

const company = (issue: string): Warning => ({ employeeCode: '', name: '', issue });

/** Form 24Q's state for a quarter: TDS and challan by month, and every gap that stops the return being filed. */
export function quarterSummary(
  fy: number, quarter: number, deductor: Deductor,
  runs: readonly { id: string; year: number; month: number }[], challans: readonly TdsChallan[], lines: readonly TdsLine[],
) {
  const warnings: Warning[] = [];
  if (!deductor.tan) warnings.push(company('Company TAN is not set: add it in Payroll settings'));
  else if (!TAN_PATTERN.test(deductor.tan)) warnings.push(company(`Company TAN ${deductor.tan} is not like ABCD12345E: correct it in Payroll settings`));
  if (!deductor.pan) warnings.push(company('Company PAN is not set: add it in Payroll settings'));

  const months: QuarterMonth[] = quarterMonths(fy, quarter).map(({ year, month }) => {
    const inMonth = lines.filter((l) => l.year === year && l.month === month && l.tds > 0);
    const tds = round2(inMonth.reduce((t, l) => t + l.tds, 0));
    const challan = challans.find((c) => c.year === year && c.month === month) ?? null;
    const label = monthName(month, year);
    if (tds > 0 && !challan) warnings.push(company(`No TDS challan entered for ${label} (TDS ${money(tds)})`));
    else if (challan && tds > challan.tax) warnings.push(company(`The challan for ${label} pays ${money(challan.tax)} of ${money(tds)} TDS`));
    const run = runs.find((r) => r.year === year && r.month === month);
    return { month, year, runId: run?.id ?? null, tds, people: inMonth.length, challan };
  });

  const seen = new Set<string>();
  for (const l of lines) {
    if (l.tds <= 0 || seen.has(l.employeeId) || (l.pan && PAN_PATTERN.test(l.pan))) continue;
    seen.add(l.employeeId);
    const issue = l.pan ? `PAN ${l.pan} is not like ABCDE1234F: left out of the deductee rows` : 'No PAN: left out of the deductee rows (TDS without a PAN is charged at 20%)';
    warnings.push({ employeeCode: l.employeeCode, name: l.name, issue });
  }

  return {
    fy, quarter, months, deductor,
    totals: { tds: round2(months.reduce((t, m) => t + m.tds, 0)), deposited: round2(months.reduce((t, m) => t + (m.challan?.tax ?? 0), 0)) },
    warnings,
    ready: warnings.length === 0,
  };
}

export type QuarterSummary = ReturnType<typeof quarterSummary>;

export const returnFileName = (fy: number, quarter: number, part: string) =>
  `24Q-FY${fy}-${String((fy + 1) % 100).padStart(2, '0')}-Q${quarter}-${part}.csv`;

/** Cess is 4% on tax, so it is 4/104 of TDS that includes it. */
export function splitTds(tds: number): { incomeTax: number; cess: number } {
  const cess = round2((tds * 4) / 104);
  return { incomeTax: round2(tds - cess), cess };
}

/** Months with a challan, numbered as the return's challan serial numbers (Sr no). */
function numbered(summary: QuarterSummary) {
  return summary.months.filter((m) => m.challan).map((m, i) => ({ ...m, challan: m.challan as TdsChallan, srNo: i + 1 }));
}

const deductible = (lines: readonly TdsLine[]) => lines.filter((l) => l.tds > 0 && l.pan !== null && PAN_PATTERN.test(l.pan));

const CHALLAN_HEADER = [
  'Sr no', 'Month', 'TDS (income tax)', 'Surcharge', 'Cess', 'Interest', 'Fee', 'Others', 'Total deposited',
  'BSR code', 'Date of deposit', 'Challan serial', 'Minor head', 'Deductee rows',
];

export function challansFile(summary: QuarterSummary, lines: readonly TdsLine[]): FilingFile {
  const people = deductible(lines);
  const rows = numbered(summary).map((m) => {
    const { incomeTax, cess } = splitTds(m.challan.tax);
    const deductees = people.filter((l) => l.year === m.year && l.month === m.month).length;
    return [
      m.srNo, monthName(m.month, m.year), money(incomeTax), money(0), money(cess), money(m.challan.interest), money(m.challan.fee), money(0),
      money(m.challan.tax + m.challan.interest + m.challan.fee), m.challan.bsrCode, ddmmyyyy(m.challan.depositDate), m.challan.challanSerial, '200', deductees,
    ];
  });
  return { fileName: returnFileName(summary.fy, summary.quarter, 'challans'), content: csv(CHALLAN_HEADER, rows), rows: rows.length, warnings: summary.warnings };
}

const DEDUCTEE_HEADER = [
  'Challan sr no', 'Employee code', 'PAN', 'Name', 'Section', 'Date of payment', 'Amount paid', 'Income tax', 'Surcharge', 'Cess',
  'Total TDS', 'Date of deduction', 'Date of deposit', 'BSR code', 'Challan serial',
];

/** Annexure I: one row per person per month with TDS. A month with no challan yet leaves the challan columns blank. */
export function deducteesFile(summary: QuarterSummary, lines: readonly TdsLine[]): FilingFile {
  const challans = numbered(summary);
  const order = (l: TdsLine) => l.year * 100 + l.month;
  const rows = deductible(lines)
    .sort((a, b) => order(a) - order(b) || a.employeeCode.localeCompare(b.employeeCode))
    .map((l) => {
      const c = challans.find((m) => m.year === l.year && m.month === l.month);
      const paidOn = ddmmyyyy(monthEnd(l.year, l.month));
      const { incomeTax, cess } = splitTds(l.tds);
      return [
        c?.srNo ?? '', l.employeeCode, l.pan, l.name, '92B', paidOn, money(l.paid), money(incomeTax), money(0), money(cess),
        money(l.tds), paidOn, c ? ddmmyyyy(c.challan.depositDate) : '', c?.challan.bsrCode ?? '', c?.challan.challanSerial ?? '',
      ];
    });
  return { fileName: returnFileName(summary.fy, summary.quarter, 'deductees'), content: csv(DEDUCTEE_HEADER, rows), rows: rows.length, warnings: summary.warnings };
}
