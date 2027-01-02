import type { TdsChallan } from './tds-challan.logic';
import { challansFile, deducteesFile, quarterMonths, quarterSummary, returnFileName, splitTds, type TdsLine } from './tds-return.logic';

const deductor = { name: 'Acme', tan: 'BLRA12345B', pan: 'AAACA1234A', address: 'Bengaluru' };
const challan = (month: number, over: Partial<TdsChallan> = {}): TdsChallan => ({
  id: `c${month}`, month, year: 2026, bsrCode: '0510002', depositDate: `2026-${String(month + 1).padStart(2, '0')}-07`, challanSerial: '00123',
  tax: 25_134, interest: 0, fee: 0, ...over,
});
const line = (month: number, over: Partial<TdsLine> = {}): TdsLine => ({
  year: 2026, month, employeeId: 'e1', employeeCode: 'E001', name: 'Ravi Kumar', pan: 'ABCDE1234F', paid: 150_000, tds: 12_567, ...over,
});
const runs = [10, 11, 12].map((m) => ({ id: `r${m}`, year: 2026, month: m }));

describe('Form 24Q', () => {
  it('knows the months of each quarter', () => {
    expect(quarterMonths(2026, 1)).toEqual([{ year: 2026, month: 4 }, { year: 2026, month: 5 }, { year: 2026, month: 6 }]);
    expect(quarterMonths(2026, 3)).toEqual([{ year: 2026, month: 10 }, { year: 2026, month: 11 }, { year: 2026, month: 12 }]);
    expect(quarterMonths(2026, 4)).toEqual([{ year: 2027, month: 1 }, { year: 2027, month: 2 }, { year: 2027, month: 3 }]);
    expect(returnFileName(2026, 3, 'challans')).toBe('24Q-FY2026-27-Q3-challans.csv');
    expect(returnFileName(2099, 4, 'salary')).toBe('24Q-FY2099-00-Q4-salary.csv');
  });

  it('splits TDS into income tax and 4% cess', () => {
    expect(splitTds(12_567)).toEqual({ incomeTax: 12_083.65, cess: 483.35 });
    expect(splitTds(104)).toEqual({ incomeTax: 100, cess: 4 });
  });

  const lines = [10, 11, 12].flatMap((m) => [line(m), line(m, { employeeId: 'e2', employeeCode: 'E002', name: 'Asha Rao' })]);

  it('is ready when TAN, PAN, challans and every PAN are in place', () => {
    const s = quarterSummary(2026, 3, deductor, runs, [challan(10), challan(11), challan(12)], lines);
    expect(s.ready).toBe(true);
    expect(s.warnings).toEqual([]);
    expect(s.months[0]).toMatchObject({ month: 10, year: 2026, runId: 'r10', tds: 25_134, people: 2, challan: { id: 'c10' } });
    expect(s.totals).toEqual({ tds: 75_402, deposited: 75_402 });
  });

  it('explains every gap', () => {
    const s = quarterSummary(2026, 3, { ...deductor, tan: null, pan: null }, runs.slice(0, 2), [challan(10, { tax: 20_000 })], [
      ...lines.filter((l) => l.month !== 12), line(11, { employeeId: 'e3', employeeCode: 'E003', name: 'No Pan', pan: null, tds: 100 }),
    ]);
    expect(s.ready).toBe(false);
    expect(s.months[2]).toEqual({ month: 12, year: 2026, runId: null, tds: 0, people: 0, challan: null });
    expect(s.warnings).toEqual([
      { employeeCode: '', name: '', issue: 'Company TAN is not set: add it in Payroll settings' },
      { employeeCode: '', name: '', issue: 'Company PAN is not set: add it in Payroll settings' },
      { employeeCode: '', name: '', issue: 'The challan for October 2026 pays 20000.00 of 25134.00 TDS' },
      { employeeCode: '', name: '', issue: 'No TDS challan entered for November 2026 (TDS 25234.00)' },
      { employeeCode: 'E003', name: 'No Pan', issue: 'No PAN: left out of the deductee rows (TDS without a PAN is charged at 20%)' },
    ]);
  });

  it('writes the challans and the deductee rows that point at them', () => {
    const withNoPan = [...lines, line(12, { employeeId: 'e3', employeeCode: 'E003', pan: null, tds: 50 })];
    const s = quarterSummary(2026, 3, deductor, runs, [challan(10), challan(12)], withNoPan);
    const challans = challansFile(s, withNoPan);
    expect(challans.fileName).toBe('24Q-FY2026-27-Q3-challans.csv');
    expect(challans.content.split('\r\n')[1]).toBe(
      '"1","October 2026","24167.31","0.00","966.69","0.00","0.00","0.00","25134.00","0510002","07/11/2026","00123","200","2"',
    );
    expect(challans.rows).toBe(2);

    const deductees = deducteesFile(s, withNoPan);
    const rows = deductees.content.split('\r\n');
    expect(deductees.rows).toBe(6);
    expect(rows[1]).toBe(
      '"1","E001","ABCDE1234F","Ravi Kumar","92B","31/10/2026","150000.00","12083.65","0.00","483.35","12567.00","31/10/2026","07/11/2026","0510002","00123"',
    );
    // November has no challan yet: its rows keep the challan columns blank.
    expect(rows[3]).toBe('"","E001","ABCDE1234F","Ravi Kumar","92B","30/11/2026","150000.00","12083.65","0.00","483.35","12567.00","30/11/2026","","",""');
    expect(rows[5]).toMatch(/^"2","E001"/);
    expect(deductees.content).not.toContain('E003');
    // November has no challan, and December's challan does not cover E003's TDS.
    expect(deductees.warnings.map((w) => w.employeeCode)).toEqual(['', '', 'E003']);
  });
});
