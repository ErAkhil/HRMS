import {
  DEFAULT_SCHEDULE, checkInStatus, checkOutStatus, compOffDaysFor, dayLeaveOf, earlyBy, expectedDay, lateBy, noShowOutcome, overBreakBy, workedMinutes,
} from './attendance-status.logic';
import { minutesOfDay, parseHHMM, zonedInstant } from './attendance-time';
import { matchCompOffs } from '../leave/comp-off.logic';

describe('attendance time', () => {
  it('parses HH:MM strictly', () => {
    expect(parseHHMM('09:30')).toBe(570);
    expect(parseHHMM('24:00')).toBeNull();
    expect(parseHHMM('9:30')).toBeNull();
  });

  it('converts org wall-clock times to UTC instants', () => {
    expect(zonedInstant('2026-12-16', 23 * 60 + 59, 'Asia/Kolkata').toISOString()).toBe('2026-12-16T18:29:00.000Z');
    expect(zonedInstant('2026-07-01', 9 * 60, 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z');
    expect(zonedInstant('2026-01-15', 9 * 60, 'America/New_York').toISOString()).toBe('2026-01-15T14:00:00.000Z');
    expect(minutesOfDay(new Date('2026-12-16T04:00:00Z'), 'Asia/Kolkata')).toBe(9 * 60 + 30);
  });
});

describe('expected day', () => {
  it('uses the full schedule without leave', () => {
    expect(expectedDay(DEFAULT_SCHEDULE, null)).toEqual({ start: 540, end: 1080, breakAllowance: 60, target: 480 });
  });

  it('expects only the other half on a half day off', () => {
    expect(expectedDay(DEFAULT_SCHEDULE, 'FIRST')).toEqual({ start: 810, end: 1080, breakAllowance: 0, target: 240 });
    expect(expectedDay(DEFAULT_SCHEDULE, 'SECOND')).toEqual({ start: 540, end: 810, breakAllowance: 0, target: 240 });
  });
});

describe('punctuality', () => {
  const day = expectedDay(DEFAULT_SCHEDULE, null);

  it('counts the whole lateness once past grace', () => {
    expect(lateBy(540 + 15, day, 15)).toBe(0);
    expect(lateBy(540 + 20, day, 15)).toBe(20);
  });

  it('flags leaving early unless clocked out automatically', () => {
    expect(earlyBy(1080 - 30, day, 15, false)).toBe(30);
    expect(earlyBy(1080 - 10, day, 15, false)).toBe(0);
    expect(earlyBy(600, day, 15, true)).toBe(0);
  });

  it('flags breaks beyond the allowance', () => {
    expect(overBreakBy(75, day)).toBe(15);
    expect(overBreakBy(45, day)).toBe(0);
  });

  it('subtracts breaks from the clocked span', () => {
    expect(workedMinutes(new Date('2026-12-16T03:30:00Z'), new Date('2026-12-16T12:30:00Z'), 60)).toBe(480);
  });
});

describe('statuses', () => {
  it('marks check-ins', () => {
    expect(checkInStatus({ remote: true, lateMinutes: 30 })).toBe('REMOTE');
    expect(checkInStatus({ remote: false, lateMinutes: 30 })).toBe('LATE');
    expect(checkInStatus({ remote: false, lateMinutes: 0 })).toBe('PRESENT');
  });

  it('turns short days into half days and keeps leave statuses', () => {
    expect(checkOutStatus({ current: 'PRESENT', worked: 200, minHours: 4, halfDayLeave: false })).toBe('HALF_DAY');
    expect(checkOutStatus({ current: 'LATE', worked: 300, minHours: 4, halfDayLeave: false })).toBe('LATE');
    expect(checkOutStatus({ current: 'PRESENT', worked: 300, minHours: 4, halfDayLeave: true })).toBe('HALF_DAY');
    expect(checkOutStatus({ current: 'ON_LEAVE', worked: 0, minHours: 4, halfDayLeave: false })).toBe('ON_LEAVE');
  });

  it('decides no-shows', () => {
    expect(noShowOutcome(undefined)).toBe('ABSENT');
    expect(noShowOutcome({ approvedFull: true, pendingFull: false, half: false })).toBe('ON_LEAVE');
    expect(noShowOutcome({ approvedFull: false, pendingFull: true, half: false })).toBeNull();
    expect(noShowOutcome({ approvedFull: false, pendingFull: false, half: true })).toBe('ABSENT');
  });

  it('adds two halves up to a whole day, held while one is undecided', () => {
    const half = (halfDayPeriod: 'FIRST' | 'SECOND', approved: boolean) => ({ approved, halfDay: true, halfDayPeriod });
    const outcome = (...rows: Parameters<typeof dayLeaveOf>[0]) => noShowOutcome(dayLeaveOf(rows));
    expect(outcome()).toBe('ABSENT');
    expect(outcome(half('FIRST', true))).toBe('ABSENT');
    expect(outcome(half('FIRST', true), half('SECOND', true))).toBe('ON_LEAVE');
    expect(outcome(half('FIRST', true), half('SECOND', false))).toBeNull();
    expect(outcome(half('FIRST', false), half('SECOND', false))).toBeNull();
    expect(outcome({ approved: true, halfDay: false, halfDayPeriod: null })).toBe('ON_LEAVE');
    expect(outcome({ approved: false, halfDay: false, halfDayPeriod: null })).toBeNull();
  });
});

describe('comp-off', () => {
  it('credits full and half days', () => {
    expect(compOffDaysFor(480, 480, 240)).toBe(1);
    expect(compOffDaysFor(300, 480, 240)).toBe(0.5);
    expect(compOffDaysFor(300, 480, 0)).toBe(0);
  });

  it('spends credits earned before the leave and not expired', () => {
    const credits = [
      { date: '2026-11-01', days: 1, expiresOn: '2026-11-30' },
      { date: '2026-12-06', days: 1, expiresOn: null },
    ];
    expect(matchCompOffs(credits, [{ startDate: '2026-11-10', days: 1 }], '2026-12-16')).toEqual({ unmatched: 0, remaining: 1 });
    expect(matchCompOffs(credits, [], '2026-12-16')).toEqual({ unmatched: 0, remaining: 1 });
    expect(matchCompOffs(credits, [{ startDate: '2026-12-01', days: 1 }, { startDate: '2026-12-01', days: 1 }], '2026-11-20'))
      .toEqual({ unmatched: 2, remaining: 0 });
  });
});
