import { ptFile } from './pt.logic';
import { filingRow } from './filing-rows.fixture';

describe('ptFile', () => {
  const blr = { name: 'Bengaluru', state: 'Karnataka' };
  const pune = { name: 'Pune', state: 'Maharashtra' };

  it('sorts by state, office and code and totals each office', () => {
    const file = ptFile(2026, 8, [
      filingRow({ employeeCode: 'E009', name: 'Zed', gross: 30_000, professionalTax: 200, location: pune }),
      filingRow({ employeeCode: 'E002', name: 'Bee', gross: 40_000, professionalTax: 200, location: blr }),
      filingRow({ employeeCode: 'E001', name: 'Aye', gross: 25_000.5, professionalTax: 200, location: blr }),
      filingRow({ employeeCode: 'E005', gross: 90_000, location: blr }),
    ]);
    expect(file.fileName).toBe('PT-2026-08.csv');
    expect(file.rows).toBe(3);
    expect(file.content.split('\r\n')).toEqual([
      '\uFEFF"State","Office","Employee code","Name","Gross","Professional tax"',
      '"Karnataka","Bengaluru","E001","Aye","25000.5","200"',
      '"Karnataka","Bengaluru","E002","Bee","40000","200"',
      '"Karnataka","Bengaluru","","Total (2)","65000.5","400"',
      '"Maharashtra","Pune","E009","Zed","30000","200"',
      '"Maharashtra","Pune","","Total (1)","30000","200"',
      '',
    ]);
    expect(file.warnings).toEqual([]);
  });

  it('warns about an office with no state', () => {
    const file = ptFile(2026, 8, [filingRow({ professionalTax: 200, location: { name: 'HQ', state: null } })]);
    expect(file.warnings).toEqual([{ employeeCode: '', name: '', issue: 'Office HQ has no state set' }]);
  });
});
