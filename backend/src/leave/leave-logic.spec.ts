import { addDays, countWorkingDays, isDayKey, todayIn, weekday } from './leave-dates';
import { carryForward, entitlementFor } from './leave-entitlement';

const MON_FRI = [1, 2, 3, 4, 5];

describe('leave dates', () => {
  it('validates calendar days', () => {
    expect(isDayKey('2026-02-28')).toBe(true);
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('2026-2-3')).toBe(false);
  });

  it('crosses month and year boundaries in UTC', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekday('2026-12-07')).toBe(1);
  });

  it('counts only working days that are not holidays', () => {
    // Mon 7 Dec – Sun 13 Dec 2026, with Wed 9 Dec a holiday
    expect(countWorkingDays('2026-12-07', '2026-12-13', MON_FRI, new Set(['2026-12-09']))).toBe(4);
    expect(countWorkingDays('2026-12-12', '2026-12-13', MON_FRI, new Set())).toBe(0);
    expect(countWorkingDays('2026-12-12', '2026-12-13', [0, 1, 2, 3, 4, 5, 6], new Set())).toBe(2);
  });

  it('resolves today in the org time zone', () => {
    const instant = new Date('2026-12-09T20:00:00Z');
    expect(todayIn('Asia/Kolkata', instant)).toBe('2026-12-10');
    expect(todayIn('America/New_York', instant)).toBe('2026-12-09');
  });
});

describe('entitlement', () => {
  const yearly = { allowance: 24, accrual: 'YEARLY' as const, prorate: true };
  const monthly = { allowance: 20, accrual: 'MONTHLY' as const, prorate: false };

  it('is the flat allowance below PRO, whatever the policy says', () => {
    expect(entitlementFor(monthly, { year: 2026, hireDate: '2026-08-20', today: '2026-09-10', advanced: false }))
      .toEqual({ full: 20, earned: 20, nextCredit: null });
  });

  it('is zero before the hire year', () => {
    expect(entitlementFor(yearly, { year: 2025, hireDate: '2026-03-01', today: '2026-09-10', advanced: true }).full).toBe(0);
  });

  it('prorates yearly allowance in the hire year, counting the joining month', () => {
    // Joins in October: 3 months left → 24 * 3/12 = 6
    expect(entitlementFor(yearly, { year: 2026, hireDate: '2026-10-25', today: '2026-11-01', advanced: true }).full).toBe(6);
    expect(entitlementFor(yearly, { year: 2027, hireDate: '2026-10-25', today: '2027-01-02', advanced: true }).full).toBe(24);
  });

  it('accrues monthly, rounded down to half days', () => {
    // 20/yr: Jan credited on 1 Jan → 1.5; by March → 5
    expect(entitlementFor(monthly, { year: 2026, hireDate: '2020-01-01', today: '2026-01-05', advanced: true }))
      .toEqual({ full: 20, earned: 1.5, nextCredit: { date: '2026-02-01', amount: 1.5 } });
    expect(entitlementFor(monthly, { year: 2026, hireDate: '2020-01-01', today: '2026-03-31', advanced: true }).earned).toBe(5);
    expect(entitlementFor(monthly, { year: 2025, hireDate: '2020-01-01', today: '2026-03-31', advanced: true }).earned).toBe(20);
    expect(entitlementFor(monthly, { year: 2027, hireDate: '2020-01-01', today: '2026-03-31', advanced: true }).earned).toBe(0);
  });

  it('starts monthly accrual next month for joiners after the 15th', () => {
    const late = entitlementFor(monthly, { year: 2026, hireDate: '2026-08-20', today: '2026-08-25', advanced: true });
    expect(late.earned).toBe(0);
    expect(late.nextCredit).toEqual({ date: '2026-09-01', amount: 1.5 });
    const early = entitlementFor(monthly, { year: 2026, hireDate: '2026-08-10', today: '2026-08-25', advanced: true });
    expect(early.earned).toBe(1.5);
  });

  it('caps carry-forward and never goes negative', () => {
    expect(carryForward(10, 24, 4)).toBe(10);
    expect(carryForward(10, 24, 20)).toBe(4);
    expect(carryForward(10, 24, 30)).toBe(0);
    expect(carryForward(0, 24, 0)).toBe(0);
  });
});
