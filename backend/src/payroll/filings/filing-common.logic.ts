import type { DayKey } from '../../leave/leave-dates';
import type { statutoryReport } from '../statutory-report.logic';

export type Warning = { employeeCode: string; name: string; issue: string };

/** Every file endpoint answers with this; the browser saves `content` as `fileName`. */
export type FilingFile = { fileName: string; content: string; rows: number; warnings: Warning[] };

export type SlipDays = { calendar: number; employed: number; paid: number; ncp: number };

/** One payslip of a run as the monthly files need it: the statutory report's row plus office, leaving day and days. */
export type FilingRow = ReturnType<typeof statutoryReport>['rows'][number] & {
  location: { name: string; state: string | null } | null;
  endDate: DayKey | null;
  days: SlipDays;
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const rupees = (n: number) => Math.round(n + Number.EPSILON);
export const money = (n: number) => round2(n).toFixed(2);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (month: number, year: number) => `${MONTHS[month - 1]} ${year}`;

export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const monthStart = (year: number, month: number): DayKey => `${year}-${String(month).padStart(2, '0')}-01`;
export const monthEnd = (year: number, month: number): DayKey => `${year}-${String(month).padStart(2, '0')}-${daysInMonth(year, month)}`;
export const monthTag = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

/** dd/mm/yyyy, as the EPFO, ESIC and Protean utilities want dates. */
export const ddmmyyyy = (day: DayKey) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** Quotes every cell, and stops a text cell from starting a spreadsheet formula (a plain number such as -4.00 is safe). */
export function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** A BOM so Excel reads names as UTF-8, CRLF line ends, as the statutory CSV the web app already makes. */
export function csv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export const UAN_PATTERN = /^\d{12}$/;
export const ESI_PATTERN = /^\d{10}$/;
export const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;

/** Why an id cannot go in a file, or null when it can. */
export function idProblem(label: string, value: string | null, pattern: RegExp, shape: string): string | null {
  if (!value) return `No ${label}: left out of the file`;
  return pattern.test(value) ? null : `${label} ${value} is not ${shape}: left out of the file`;
}

/**
 * Days from the payslip's stored tax detail. Payslips run before the days were stored count the whole calendar month
 * as employed and the unpaid share of pay as days not paid.
 */
export function slipDays(taxDetail: unknown, year: number, month: number, grossPay: number, otherDeductions: number): SlipDays {
  const stored = typeof taxDetail === 'object' && taxDetail !== null && 'days' in taxDetail ? taxDetail.days : null;
  if (typeof stored === 'object' && stored !== null) {
    const d = stored as Record<string, unknown>;
    const { calendar, employed, paid, ncp } = d;
    if (typeof calendar === 'number' && typeof employed === 'number' && typeof paid === 'number' && typeof ncp === 'number') {
      return { calendar, employed, paid, ncp };
    }
  }
  const calendar = daysInMonth(year, month);
  const paid = Math.round(calendar * (1 - (grossPay > 0 ? otherDeductions / grossPay : 0)));
  return { calendar, employed: calendar, paid, ncp: calendar - paid };
}
