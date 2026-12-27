import { defaultSalaryDay, historyRows, paidMonthRefusal, salaryDayRefusal, salaryOn } from './salary-history.logic';

const history = [
  { annualSalary: 600_000, effectiveFrom: '2026-01-01' },
  { annualSalary: 900_000, effectiveFrom: '2027-01-01' },
  { annualSalary: 700_000, effectiveFrom: '2026-06-01' },
];

describe('salaryOn', () => {
  it('takes the latest revision on or before the day, whatever the order', () => {
    expect(salaryOn(history, '2026-05-31', 1)).toBe(600_000);
    expect(salaryOn(history, '2026-06-01', 1)).toBe(700_000);
    expect(salaryOn(history, '2026-12-31', 1)).toBe(700_000);
    expect(salaryOn(history, '2027-01-01', 1)).toBe(900_000);
  });

  it('uses the first revision before history starts, and the fallback without any', () => {
    expect(salaryOn(history, '2025-01-01', 1)).toBe(600_000);
    expect(salaryOn([], '2026-01-01', 42)).toBe(42);
  });
});

describe('salaryDayRefusal', () => {
  const today = '2026-12-27';
  it('accepts days from the start date to a year ahead', () => {
    for (const day of ['2026-01-01', today, '2027-12-27']) expect(salaryDayRefusal(day, '2026-01-01', today)).toBeNull();
  });

  it('refuses a bad date, a day before the start date, or too far ahead', () => {
    expect(salaryDayRefusal('2026-02-30', '2026-01-01', today)).toMatch(/YYYY-MM-DD/);
    expect(salaryDayRefusal('2025-12-31', '2026-01-01', today)).toMatch(/before the start date, 2026-01-01/);
    expect(salaryDayRefusal('2028-01-01', '2026-01-01', today)).toMatch(/later than 2027-12-28/);
  });
});

describe('paidMonthRefusal', () => {
  it('allows any day when no payroll has run, or from the month after the last run', () => {
    expect(paidMonthRefusal('2020-01-01', null)).toBeNull();
    expect(paidMonthRefusal('2027-01-01', { month: 12, year: 2026 })).toBeNull();
    expect(paidMonthRefusal('2026-07-01', { month: 6, year: 2026 })).toBeNull();
  });

  it('refuses a day in or before the last month that was run, and says the first day allowed', () => {
    expect(paidMonthRefusal('2026-12-31', { month: 12, year: 2026 }))
      .toBe('Payroll for December 2026 has already been run. Date the change from 1 January 2027 or later.');
    expect(paidMonthRefusal('2026-03-15', { month: 6, year: 2026 })).toMatch(/June 2026 .* from 1 July 2026/);
  });
});

describe('defaultSalaryDay', () => {
  it('is today, or the start date for someone who has not started', () => {
    expect(defaultSalaryDay('2026-12-27', '2020-01-01')).toBe('2026-12-27');
    expect(defaultSalaryDay('2026-12-27', '2027-02-01')).toBe('2027-02-01');
  });
});

describe('historyRows', () => {
  it('lists newest first and marks the past, current and upcoming rows', () => {
    expect(historyRows(history, '2026-12-27').map((r) => [r.effectiveFrom, r.status])).toEqual([
      ['2027-01-01', 'UPCOMING'], ['2026-06-01', 'CURRENT'], ['2026-01-01', 'PAST'],
    ]);
  });

  it('has no current row before someone starts', () => {
    expect(historyRows([history[1]], '2026-12-27').map((r) => r.status)).toEqual(['UPCOMING']);
  });
});
