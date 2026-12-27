import { monthSalary, monthlyPay, payDays, payrollTotals } from './payroll.logic';

describe('monthlyPay', () => {
  it('pays one twelfth of the annual salary', () => {
    expect(monthlyPay(180_000)).toEqual({
      basicSalary: 10_000, hra: 4_000, allowances: 1_000, grossPay: 15_000,
      taxDeduction: 1_500, pfDeduction: 1_200, otherDeductions: 0, netPay: 12_300,
    });
  });

  it.each([1, 100_000, 165_000, 828_107.33, 20_000_000])('keeps the parts equal to the whole for %d', (annual) => {
    const p = monthlyPay(annual);
    expect(p.basicSalary + p.hra + p.allowances).toBeCloseTo(p.grossPay, 2);
    expect(p.grossPay - p.taxDeduction - p.pfDeduction).toBeCloseTo(p.netPay, 2);
    expect(Math.abs(p.grossPay * 12 - annual)).toBeLessThanOrEqual(0.06);
  });

  it('pays nothing for a zero salary', () => {
    expect(monthlyPay(0)).toMatchObject({ grossPay: 0, netPay: 0 });
  });
});

describe('part months', () => {
  const d = (key: string) => new Date(`${key}T00:00:00.000Z`);
  const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];

  it('counts only days between joining and leaving', () => {
    expect(payDays(week, { startDate: d('2026-12-08'), endDate: d('2026-12-09') }, [])).toEqual({ working: 4, employed: 2, unpaid: 0 });
    expect(payDays(week, { startDate: d('2027-01-01'), endDate: null }, []).employed).toBe(0);
  });

  it('counts unpaid leave on employed working days once', () => {
    const leave = [
      { startDate: d('2026-12-05'), endDate: d('2026-12-07'), halfDay: false },
      { startDate: d('2026-12-07'), endDate: d('2026-12-07'), halfDay: true },
      { startDate: d('2026-12-09'), endDate: d('2026-12-09'), halfDay: true },
    ];
    expect(payDays(week, { startDate: d('2020-01-01'), endDate: null }, leave).unpaid).toBe(1.5);
  });

  it('halves everything for half a month', () => {
    expect(monthlyPay(180_000, { working: 20, employed: 10, unpaid: 0 })).toMatchObject({ grossPay: 7_500, netPay: 6_150 });
  });

  it('shows unpaid leave as a deduction and does not tax it', () => {
    expect(monthlyPay(180_000, { working: 20, employed: 20, unpaid: 5 })).toMatchObject({
      grossPay: 15_000, otherDeductions: 3_750, taxDeduction: 1_125, pfDeduction: 900, netPay: 9_225,
    });
  });

  it('never pays below zero', () => {
    expect(monthlyPay(180_000, { working: 20, employed: 20, unpaid: 20 }).netPay).toBe(0);
    expect(monthlyPay(180_000, { working: 20, employed: 0, unpaid: 0 }).netPay).toBe(0);
  });
});

describe('monthSalary', () => {
  const d = (key: string) => new Date(`${key}T00:00:00.000Z`);
  const dec = { first: '2026-12-01', last: '2026-12-31' };
  const always = { startDate: d('2020-01-01'), endDate: null };
  const raise = [{ annualSalary: 600_000, effectiveFrom: '2020-01-01' }, { annualSalary: 900_000, effectiveFrom: '2026-12-15' }];

  it('uses the one salary in force all month, exactly', () => {
    expect(monthSalary([{ annualSalary: 828_107.33, effectiveFrom: '2020-01-01' }], dec, always, 1)).toEqual({
      annualSalary: 828_107.33, segments: [{ from: '2026-12-01', to: '2026-12-31', annualSalary: 828_107.33 }],
    });
  });

  it('splits a month around a raise by calendar days', () => {
    const { annualSalary, segments } = monthSalary(raise, dec, always, 1);
    expect(segments).toEqual([
      { from: '2026-12-01', to: '2026-12-14', annualSalary: 600_000 },
      { from: '2026-12-15', to: '2026-12-31', annualSalary: 900_000 },
    ]);
    expect(monthlyPay(annualSalary).grossPay).toBe(63_709.68);
  });

  it('pays earlier months at the salary of the time, not today\'s', () => {
    expect(monthSalary(raise, { first: '2026-03-01', last: '2026-03-31' }, always, 900_000).annualSalary).toBe(600_000);
  });

  it('weighs only the days employed, and leaves the joining share to monthlyPay', () => {
    const joiner = { startDate: d('2026-12-10'), endDate: null };
    const { annualSalary } = monthSalary([{ annualSalary: 600_000, effectiveFrom: '2026-12-10' }, raise[1]], dec, joiner, 1);
    // 5 of 22 employed days at 600,000, 17 at 900,000.
    expect(annualSalary).toBeCloseTo((600_000 * 5 + 900_000 * 17) / 22, 6);
    const leaver = { startDate: d('2020-01-01'), endDate: d('2026-12-14') };
    expect(monthSalary(raise, dec, leaver, 1).annualSalary).toBe(600_000);
  });

  it('falls back to the current salary without any history', () => {
    expect(monthSalary([], dec, always, 120_000).annualSalary).toBe(120_000);
  });
});

describe('payrollTotals', () => {
  it('matches the sum of the payslips', () => {
    const t = payrollTotals([monthlyPay(180_000), monthlyPay(100_000)]);
    expect(t.totalGross).toBe(23_333.33);
    expect(t.totalGross - t.totalDeductions).toBeCloseTo(t.totalNet, 2);
  });

  it('is zero without employees', () => {
    expect(payrollTotals([])).toEqual({ totalGross: 0, totalDeductions: 0, totalNet: 0 });
  });
});
