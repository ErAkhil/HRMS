import { statutoryReport, storedPfWage, type StatutorySlip } from './statutory-report.logic';

const slip = (over: Partial<StatutorySlip>): StatutorySlip => ({
  employeeId: 'e', name: 'A B', employeeCode: 'E1', uan: null, esiNumber: null, pan: null, location: null,
  grossPay: 0, otherDeductions: 0, pfDeduction: 0, pfEmployer: 0, epsEmployer: 0, esiDeduction: 0, esiEmployer: 0,
  professionalTax: 0, taxDeduction: 0, pfWage: null, ...over,
});

describe('statutoryReport', () => {
  const chd = { name: 'Chandigarh', state: 'Chandigarh' };
  const blr = { name: 'Bengaluru', state: 'Karnataka' };
  const report = statutoryReport(8, 2026, [
    slip({ employeeId: 'a', grossPay: 150_000, pfDeduction: 1800, pfEmployer: 550, epsEmployer: 1250, taxDeduction: 12_567, pfWage: 15_000, location: blr, professionalTax: 200 }),
    slip({ employeeId: 'b', grossPay: 20_000, pfDeduction: 1600, pfEmployer: 489, epsEmployer: 1111, esiDeduction: 150, esiEmployer: 650, pfWage: 13_333.34, location: blr, professionalTax: 200 }),
    slip({ employeeId: 'c', grossPay: 30_000, otherDeductions: 10_000, pfDeduction: 1200, location: chd }),
  ]);

  it('totals PF, ESI and TDS with member counts', () => {
    expect(report.pf).toEqual({ members: 3, employee: 4600, employerEpf: 1039, employerEps: 2361, total: 8000 });
    expect(report.esi).toEqual({ members: 1, employee: 150, employer: 650, total: 800 });
    expect(report.tds).toEqual({ people: 1, total: 12_567 });
  });

  it('groups professional tax by office, leaving out offices with none', () => {
    expect(report.professionalTax).toEqual([{ location: 'Bengaluru', state: 'Karnataka', people: 2, amount: 400 }]);
  });

  it('gives each row its earned gross and PF wage, worked back from 12% on older payslips', () => {
    expect(report.rows.map((r) => [r.employeeId, r.gross, r.pfWage])).toEqual([['a', 150_000, 15_000], ['b', 20_000, 13_333.34], ['c', 20_000, 10_000]]);
  });

  it('reads the PF wage from stored tax detail only when it is a number', () => {
    expect(storedPfWage({ pfWage: 15_000 })).toBe(15_000);
    expect(storedPfWage({ pfWage: '15000' })).toBeNull();
    expect(storedPfWage(null)).toBeNull();
    expect(storedPfWage([1])).toBeNull();
  });
});
