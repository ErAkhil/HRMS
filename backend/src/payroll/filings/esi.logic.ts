import {
  csv, ddmmyyyy, ESI_PATTERN, idProblem, monthEnd, monthStart, monthTag, rupees, type FilingFile, type FilingRow, type Warning,
} from './filing-common.logic';

const HEADER = ['IP Number', 'IP Name', 'No of Days', 'Total Monthly Wages', 'Reason Code for Zero workings days', 'Last Working Day'];

/** ESIC reason codes: 0 worked, 1 on leave (no days), 2 left service (needs the last working day). */
export function esiReason(days: number, endDate: string | null, year: number, month: number): { code: number; lastDay: string } {
  // CA to confirm: a leaver is reported with code 2 and the last working day even with days worked, as ESIC asks.
  if (endDate && endDate >= monthStart(year, month) && endDate <= monthEnd(year, month)) return { code: 2, lastDay: ddmmyyyy(endDate) };
  return { code: days > 0 ? 0 : 1, lastDay: '' };
}

/** ESIC monthly contribution rows, to paste into ESIC's Excel template: everyone with ESI this month. */
export function esiFile(year: number, month: number, rows: readonly FilingRow[]): FilingFile {
  const warnings: Warning[] = [];
  const lines: (string | number)[][] = [];
  for (const r of rows) {
    if (r.esiEmployee <= 0 && r.esiEmployer <= 0) continue;
    const problem = idProblem('ESI number', r.esiNumber, ESI_PATTERN, '10 digits');
    if (problem) {
      warnings.push({ employeeCode: r.employeeCode, name: r.name, issue: problem });
      continue;
    }
    const reason = esiReason(r.days.paid, r.endDate, year, month);
    lines.push([r.esiNumber ?? '', r.name, r.days.paid, rupees(r.gross), reason.code, reason.lastDay]);
  }
  return { fileName: `ESI-${monthTag(year, month)}.csv`, content: csv(HEADER, lines), rows: lines.length, warnings };
}
