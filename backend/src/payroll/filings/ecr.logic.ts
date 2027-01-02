import { PF } from '../statutory/rules-fy2026';
import { idProblem, monthTag, rupees, UAN_PATTERN, type FilingFile, type FilingRow, type Warning } from './filing-common.logic';

const SEPARATOR = '#~#';

/** A name must not carry the field separator or a line break into the file. */
const cleanName = (name: string) => name.replace(/[#~\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * EPFO ECR 2.0 text file: one line per member with employee PF, fields joined by #~#, whole rupees:
 * UAN, name, gross wages, EPF wages, EPS wages, EDLI wages, EPF (employee), EPS, EPF-EPS difference, NCP days, refund.
 */
export function ecrFile(year: number, month: number, rows: readonly FilingRow[]): FilingFile {
  const warnings: Warning[] = [];
  const lines: string[] = [];
  for (const r of rows) {
    if (r.pfEmployee <= 0) continue;
    const problem = idProblem('UAN', r.uan, UAN_PATTERN, '12 digits');
    if (problem) {
      warnings.push({ employeeCode: r.employeeCode, name: r.name, issue: problem });
      continue;
    }
    const epsWage = r.eps > 0 ? Math.min(r.pfWage, PF.epsWageCap) : 0;
    lines.push([
      r.uan, cleanName(r.name), rupees(r.gross), rupees(r.pfWage), rupees(epsWage), rupees(Math.min(r.pfWage, PF.edliWageCap)),
      rupees(r.pfEmployee), rupees(r.eps), rupees(r.pfEmployer), r.days.ncp, 0,
    ].join(SEPARATOR));
  }
  return { fileName: `ECR-${monthTag(year, month)}.txt`, content: lines.join('\n'), rows: lines.length, warnings };
}
