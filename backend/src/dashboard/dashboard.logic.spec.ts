import { toDate } from '../leave/leave-dates';
import {
  anniversaryKeys, attritionPct, averageClock, averageDaysToHire, countByStatus, isWorkingDay, monthOf, nextAnniversary,
  round1, tenureMonths, workingDaysSoFar,
} from './dashboard.logic';

const MON_FRI = [1, 2, 3, 4, 5];

describe('monthOf', () => {
  it('gives the month and the first day of the next, across a year end', () => {
    expect(monthOf('2026-12-23')).toEqual({ label: '2026-12', year: 2026, month: 12, first: '2026-12-01', next: '2027-01-01' });
    expect(monthOf('2026-02-10').next).toBe('2026-03-01');
  });
});

describe('tenureMonths', () => {
  it('counts whole months only', () => {
    expect(tenureMonths('2025-12-23', '2026-12-23')).toBe(12);
    expect(tenureMonths('2025-12-24', '2026-12-23')).toBe(11);
    expect(tenureMonths('2026-12-01', '2026-12-23')).toBe(0);
  });

  it('is never negative for a future start', () => {
    expect(tenureMonths('2027-02-01', '2026-12-23')).toBe(0);
  });
});

describe('attritionPct', () => {
  it('divides leavers by everyone employed this month, one decimal', () => {
    expect(attritionPct(1, 2)).toBe(33.3);
    expect(attritionPct(0, 10)).toBe(0);
  });

  it('is null with nobody to count', () => {
    expect(attritionPct(0, 0)).toBeNull();
  });
});

describe('working days', () => {
  it('counts the work week up to and including today, minus holidays', () => {
    // December 2026 starts on a Tuesday; the 23rd is a Wednesday.
    expect(workingDaysSoFar('2026-12-23', MON_FRI, [])).toBe(17);
    expect(workingDaysSoFar('2026-12-23', MON_FRI, [toDate('2026-12-02')])).toBe(16);
  });

  it('knows weekends and holidays are not working days', () => {
    expect(isWorkingDay('2026-12-23', MON_FRI, [])).toBe(true);
    expect(isWorkingDay('2026-12-26', MON_FRI, [])).toBe(false);
    expect(isWorkingDay('2026-12-25', MON_FRI, [toDate('2026-12-25')])).toBe(false);
  });
});

describe('averageClock', () => {
  it('averages check-ins in the company time zone', () => {
    // 03:30 and 03:54 UTC are 09:00 and 09:24 in India.
    expect(averageClock([new Date('2026-12-01T03:30:00Z'), new Date('2026-12-02T03:54:00Z')], 'Asia/Kolkata')).toBe('09:12');
  });

  it('is null with no check-ins', () => {
    expect(averageClock([], 'Asia/Kolkata')).toBeNull();
  });
});

describe('anniversaries', () => {
  it('lists month-days through the window, across a year end', () => {
    const keys = anniversaryKeys('2026-12-30', 3);
    expect(keys).toEqual(['12-30', '12-31', '01-01', '01-02']);
  });

  it('includes 29 February on the 28th in a non-leap year', () => {
    expect(anniversaryKeys('2027-02-28', 0)).toEqual(['02-28', '02-29']);
    expect(nextAnniversary('2024-02-29', '2027-02-01')).toEqual({ date: '2027-02-28', years: 3 });
  });

  it('finds the next anniversary on or after today', () => {
    expect(nextAnniversary('2020-12-23', '2026-12-23')).toEqual({ date: '2026-12-23', years: 6 });
    expect(nextAnniversary('2020-01-05', '2026-12-23')).toEqual({ date: '2027-01-05', years: 7 });
  });
});

describe('averageDaysToHire', () => {
  it('averages days from application to hire, one decimal', () => {
    expect(averageDaysToHire([
      { appliedAt: new Date('2026-12-01T00:00:00Z'), hiredAt: new Date('2026-12-11T00:00:00Z') },
      { appliedAt: new Date('2026-12-01T00:00:00Z'), hiredAt: new Date('2026-12-06T12:00:00Z') },
    ])).toBe(7.8);
  });

  it('is null with no hires', () => {
    expect(averageDaysToHire([])).toBeNull();
  });
});

describe('countByStatus', () => {
  it('fills missing statuses with zero and ignores others', () => {
    expect(countByStatus([{ status: 'LATE', _count: 2 }, { status: 'OTHER', _count: 9 }], ['PRESENT', 'LATE'] as const)).toEqual({ PRESENT: 0, LATE: 2 });
  });
});

it('rounds to one decimal', () => {
  expect(round1(7.25)).toBe(7.3);
});
