import { ecrFile } from './ecr.logic';
import { filingRow } from './filing-rows.fixture';

describe('ecrFile', () => {
  const full = filingRow({ gross: 150_000, pfWage: 15_000, pfEmployee: 1800, pfEmployer: 550, eps: 1250 });
  const small = filingRow({
    employeeId: 'e2', employeeCode: 'E002', name: 'Asha #~# Rao', uan: '100000000002', gross: 19_999.6, pfWage: 13_333.34,
    pfEmployee: 1600, pfEmployer: 489, eps: 1111, days: { calendar: 31, employed: 31, paid: 28, ncp: 3 },
  });

  it('writes one #~# line per PF member in whole rupees', () => {
    const file = ecrFile(2026, 8, [full, small, filingRow({ employeeId: 'e3', employeeCode: 'E003' })]);
    expect(file.fileName).toBe('ECR-2026-08.txt');
    expect(file.content.split('\n')).toEqual([
      '100000000001#~#Ravi Kumar#~#150000#~#15000#~#15000#~#15000#~#1800#~#1250#~#550#~#0#~#0',
      '100000000002#~#Asha Rao#~#20000#~#13333#~#13333#~#13333#~#1600#~#1111#~#489#~#3#~#0',
    ]);
    expect(file.rows).toBe(2);
    expect(file.warnings).toEqual([]);
  });

  it('caps EPS and EDLI wages at 15,000 and gives no EPS wages without EPS', () => {
    const above = filingRow({ gross: 300_000, pfWage: 25_000, pfEmployee: 3000, pfEmployer: 3000, eps: 0 });
    expect(ecrFile(2026, 8, [above]).content).toBe('100000000001#~#Ravi Kumar#~#300000#~#25000#~#0#~#15000#~#3000#~#0#~#3000#~#0#~#0');
  });

  it('leaves out a member without a valid UAN and warns', () => {
    const file = ecrFile(2026, 8, [{ ...full, uan: null }, { ...small, uan: '12345' }]);
    expect(file.content).toBe('');
    expect(file.warnings).toEqual([
      { employeeCode: 'E001', name: 'Ravi Kumar', issue: 'No UAN: left out of the file' },
      { employeeCode: 'E002', name: 'Asha #~# Rao', issue: 'UAN 12345 is not 12 digits: left out of the file' },
    ]);
  });
});
