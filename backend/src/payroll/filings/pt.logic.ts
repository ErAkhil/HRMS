import { csv, monthTag, round2, type FilingFile, type FilingRow, type Warning } from './filing-common.logic';

const HEADER = ['State', 'Office', 'Employee code', 'Name', 'Gross', 'Professional tax'];
const NO_OFFICE = 'No office';

/**
 * Professional tax by state and office, each office followed by its total, for the state returns. Offices are the
 * ones people are in now: payslips do not record the office.
 */
export function ptFile(year: number, month: number, rows: readonly FilingRow[]): FilingFile {
  const people = rows
    .filter((r) => r.professionalTax > 0)
    .map((r) => ({ ...r, state: r.location?.state ?? '', office: r.location?.name ?? NO_OFFICE }))
    .sort((a, b) => a.state.localeCompare(b.state) || a.office.localeCompare(b.office) || a.employeeCode.localeCompare(b.employeeCode));
  const lines: (string | number)[][] = [];
  const warnings: Warning[] = [];
  people.forEach((p, i) => {
    lines.push([p.state, p.office, p.employeeCode, p.name, round2(p.gross), round2(p.professionalTax)]);
    const next = people[i + 1];
    if (next && next.state === p.state && next.office === p.office) return;
    const office = people.filter((o) => o.state === p.state && o.office === p.office);
    lines.push([p.state, p.office, '', `Total (${office.length})`, round2(office.reduce((t, o) => t + o.gross, 0)), round2(office.reduce((t, o) => t + o.professionalTax, 0))]);
    if (!p.state) {
      const issue = p.office === NO_OFFICE
        ? `${office.length} with professional tax but no office`
        : `Office ${p.office} has no state set`;
      warnings.push({ employeeCode: '', name: '', issue });
    }
  });
  return { fileName: `PT-${monthTag(year, month)}.csv`, content: csv(HEADER, lines), rows: people.length, warnings };
}
