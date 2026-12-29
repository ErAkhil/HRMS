import { BP, PF } from './statutory/rules-fy2026';

export type StatutorySlip = {
  employeeId: string; name: string; employeeCode: string; uan: string | null; esiNumber: string | null; pan: string | null;
  location: { name: string; state: string | null } | null;
  grossPay: number; otherDeductions: number; pfDeduction: number; pfEmployer: number; epsEmployer: number;
  esiDeduction: number; esiEmployer: number; professionalTax: number; taxDeduction: number;
  /** taxDetail.pfWage on statutory payslips; null on older ones. */
  pfWage: number | null;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const total = <T>(list: readonly T[], pick: (t: T) => number) => round2(list.reduce((t, x) => t + pick(x), 0));

/** taxDetail is stored JSON: read pfWage only when it is a number. */
export function storedPfWage(taxDetail: unknown): number | null {
  if (typeof taxDetail !== 'object' || taxDetail === null || !('pfWage' in taxDetail)) return null;
  const value = taxDetail.pfWage;
  return typeof value === 'number' ? value : null;
}

/**
 * PF, ESI, professional tax and TDS figures for one run, as the challans and returns need them. Payslips from before
 * statutory payroll have no stored PF wage; it is worked back from the 12% employee PF.
 */
export function statutoryReport(month: number, year: number, slips: readonly StatutorySlip[]) {
  const rows = slips.map((s) => ({
    employeeId: s.employeeId, name: s.name, employeeCode: s.employeeCode, uan: s.uan, esiNumber: s.esiNumber, pan: s.pan,
    gross: round2(s.grossPay - s.otherDeductions),
    pfWage: s.pfWage ?? round2((s.pfDeduction * BP) / PF.employeeBp),
    pfEmployee: s.pfDeduction, pfEmployer: s.pfEmployer, eps: s.epsEmployer,
    esiEmployee: s.esiDeduction, esiEmployer: s.esiEmployer, professionalTax: s.professionalTax, tds: s.taxDeduction,
  }));
  const pfMembers = rows.filter((r) => r.pfEmployee > 0);
  const esiMembers = rows.filter((r) => r.esiEmployee > 0 || r.esiEmployer > 0);
  const ptGroups = new Map<string, { location: string; state: string | null; people: number; amount: number }>();
  slips.forEach((s) => {
    if (s.professionalTax <= 0) return;
    const location = s.location?.name ?? 'No office';
    const group = ptGroups.get(location) ?? { location, state: s.location?.state ?? null, people: 0, amount: 0 };
    ptGroups.set(location, { ...group, people: group.people + 1, amount: round2(group.amount + s.professionalTax) });
  });
  const pf = { members: pfMembers.length, employee: total(rows, (r) => r.pfEmployee), employerEpf: total(rows, (r) => r.pfEmployer), employerEps: total(rows, (r) => r.eps) };
  const esi = { members: esiMembers.length, employee: total(rows, (r) => r.esiEmployee), employer: total(rows, (r) => r.esiEmployer) };
  return {
    month, year,
    pf: { ...pf, total: round2(pf.employee + pf.employerEpf + pf.employerEps) },
    esi: { ...esi, total: round2(esi.employee + esi.employer) },
    professionalTax: [...ptGroups.values()].sort((a, b) => a.location.localeCompare(b.location)),
    tds: { people: rows.filter((r) => r.tds > 0).length, total: total(rows, (r) => r.tds) },
    rows,
  };
}
