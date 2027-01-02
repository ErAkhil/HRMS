import { csv, csvCell, ddmmyyyy, idProblem, monthEnd, slipDays, UAN_PATTERN } from './filing-common.logic';

describe('filing helpers', () => {
  it('quotes every cell and stops text from starting a formula', () => {
    expect(csvCell('Ravi "R" K')).toBe('"Ravi ""R"" K"');
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvCell('+91')).toBe(`"'+91"`);
    expect(csvCell('@x')).toBe(`"'@x"`);
    expect(csvCell('-5')).toBe('"-5"');
    expect(csvCell('-4.00')).toBe('"-4.00"');
    expect(csvCell('-1+2')).toBe(`"'-1+2"`);
    expect(csvCell(-500)).toBe('"-500"');
    expect(csvCell(null)).toBe('""');
  });

  it('writes a CSV with a BOM and CRLF line ends', () => {
    expect(csv(['A', 'B'], [[1, 'x']])).toBe('\uFEFF"A","B"\r\n"1","x"\r\n');
  });

  it('formats dates and month ends', () => {
    expect(ddmmyyyy('2026-08-05')).toBe('05/08/2026');
    expect(monthEnd(2027, 2)).toBe('2027-02-28');
  });

  it('says why an id cannot go in a file', () => {
    expect(idProblem('UAN', null, UAN_PATTERN, '12 digits')).toBe('No UAN: left out of the file');
    expect(idProblem('UAN', '123', UAN_PATTERN, '12 digits')).toBe('UAN 123 is not 12 digits: left out of the file');
    expect(idProblem('UAN', '100000000001', UAN_PATTERN, '12 digits')).toBeNull();
  });

  it('reads stored days, and works them out from pay on older payslips', () => {
    expect(slipDays({ days: { calendar: 31, employed: 16, paid: 13, ncp: 3 } }, 2026, 8, 1, 0)).toEqual({ calendar: 31, employed: 16, paid: 13, ncp: 3 });
    // 10,000 of 31,000 unpaid: 31 x 21/31 = 21 paid.
    expect(slipDays({ pfWage: 15_000 }, 2026, 8, 31_000, 10_000)).toEqual({ calendar: 31, employed: 31, paid: 21, ncp: 10 });
    expect(slipDays(null, 2026, 9, 0, 0)).toEqual({ calendar: 30, employed: 30, paid: 30, ncp: 0 });
    expect(slipDays({ days: { calendar: '31' } }, 2026, 9, 100, 0).calendar).toBe(30);
  });
});
