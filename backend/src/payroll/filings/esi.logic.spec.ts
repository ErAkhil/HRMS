import { esiFile, esiReason } from './esi.logic';
import { filingRow } from './filing-rows.fixture';

describe('esiFile', () => {
  it('gives reason 0 for days worked, 2 with the last day for a leaver, 1 for no days', () => {
    expect(esiReason(31, null, 2026, 8)).toEqual({ code: 0, lastDay: '' });
    expect(esiReason(12, '2026-08-12', 2026, 8)).toEqual({ code: 2, lastDay: '12/08/2026' });
    expect(esiReason(31, '2026-09-30', 2026, 8)).toEqual({ code: 0, lastDay: '' });
    expect(esiReason(0, null, 2026, 8)).toEqual({ code: 1, lastDay: '' });
  });

  it('lists everyone with ESI and warns about a missing number', () => {
    const file = esiFile(2026, 8, [
      filingRow({ gross: 20_000.4, esiEmployee: 150, esiEmployer: 650, days: { calendar: 31, employed: 31, paid: 29, ncp: 2 } }),
      filingRow({ employeeCode: 'E002', name: 'Asha Rao', esiNumber: null, esiEmployee: 100, esiEmployer: 400 }),
      filingRow({ employeeCode: 'E003', gross: 90_000 }),
    ]);
    expect(file.fileName).toBe('ESI-2026-08.csv');
    expect(file.content).toBe(
      '\uFEFF"IP Number","IP Name","No of Days","Total Monthly Wages","Reason Code for Zero workings days","Last Working Day"\r\n'
      + '"2200000001","Ravi Kumar","29","20000","0",""\r\n',
    );
    expect(file.rows).toBe(1);
    expect(file.warnings).toEqual([{ employeeCode: 'E002', name: 'Asha Rao', issue: 'No ESI number: left out of the file' }]);
  });
});
