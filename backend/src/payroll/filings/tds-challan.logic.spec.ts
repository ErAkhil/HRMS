import { depositDateProblem, toChallan } from './tds-challan.logic';

describe('TDS challan', () => {
  it('turns a stored row into numbers and a day', () => {
    expect(toChallan({
      id: 'c1', month: 8, year: 2026, bsrCode: '0510002', depositDate: new Date('2026-09-07T00:00:00.000Z'), challanSerial: '00123',
      tax: '12567.00', interest: 0, fee: '0',
    })).toEqual({ id: 'c1', month: 8, year: 2026, bsrCode: '0510002', depositDate: '2026-09-07', challanSerial: '00123', tax: 12_567, interest: 0, fee: 0 });
  });

  it('refuses a deposit before the salary month or in the future', () => {
    expect(depositDateProblem('2026-07-31', 2026, 8, '2026-12-29')).toMatch(/before 2026-08-01/);
    expect(depositDateProblem('2026-12-30', 2026, 8, '2026-12-29')).toMatch(/future/);
    expect(depositDateProblem('2026-08-01', 2026, 8, '2026-12-29')).toBeNull();
    expect(depositDateProblem('2026-12-29', 2026, 8, '2026-12-29')).toBeNull();
  });
});
