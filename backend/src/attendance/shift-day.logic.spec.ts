import { DEFAULT_SCHEDULE, earlyBy, expectedDay, lateBy, type ScheduleRule } from './attendance-status.logic';
import { formatHHMM, minutesFrom, minutesOfDay, zonedInstant } from './attendance-time';
import { correctionSpan, isOvernight, overnightClose, scheduleProblem, shiftDay, shiftIsOver } from './shift-day.logic';

const IST = 'Asia/Kolkata';
const NEW_YORK = 'America/New_York';
const D = '2026-12-16';
const NEXT = '2026-12-17';
const night: ScheduleRule = { ...DEFAULT_SCHEDULE, name: 'Night', startTime: '22:00', endTime: '06:00' };
const at = (day: string, hhmm: string, tz = IST) => {
  const [h, m] = hhmm.split(':').map(Number);
  return zonedInstant(day, h * 60 + m, tz);
};
const open = (checkIn: Date) => ({ checkIn, checkOut: null });

describe('minutesFrom', () => {
  it('matches minutesOfDay on the same day and keeps counting past midnight', () => {
    expect(minutesFrom(D, at(D, '09:20'), IST)).toBe(minutesOfDay(at(D, '09:20'), IST));
    expect(minutesFrom(D, at(D, '23:59'), IST)).toBe(1439);
    expect(minutesFrom(D, at(NEXT, '00:00'), IST)).toBe(1440);
    expect(minutesFrom(D, at(NEXT, '06:00'), IST)).toBe(1800);
  });

  it('counts wall-clock time across daylight saving changes', () => {
    expect(minutesFrom('2026-03-07', at('2026-03-08', '06:00', NEW_YORK), NEW_YORK)).toBe(1800);
    expect(minutesFrom('2026-10-31', at('2026-11-01', '06:00', NEW_YORK), NEW_YORK)).toBe(1800);
  });

  it('shows next-day minutes as clock time', () => {
    expect(formatHHMM(1800)).toBe('06:00');
    expect(formatHHMM(1440)).toBe('00:00');
    expect(formatHHMM(1080)).toBe('18:00');
  });
});

describe('overnight expectations', () => {
  it('measures the shift across midnight', () => {
    expect(expectedDay(night, null)).toEqual({ start: 1320, end: 1800, breakAllowance: 60, target: 420 });
    expect(expectedDay(night, 'FIRST')).toEqual({ start: 1560, end: 1800, breakAllowance: 0, target: 210 });
    expect(expectedDay(night, 'SECOND')).toEqual({ start: 1320, end: 1560, breakAllowance: 0, target: 210 });
  });

  it('judges late and early on both sides of midnight', () => {
    const day = expectedDay(night, null);
    expect(lateBy(minutesFrom(D, at(D, '22:10'), IST), day, 15)).toBe(0);
    expect(lateBy(minutesFrom(D, at(NEXT, '00:30'), IST), day, 15)).toBe(150);
    expect(earlyBy(minutesFrom(D, at(D, '23:30'), IST), day, 15, false)).toBe(390);
    expect(earlyBy(minutesFrom(D, at(NEXT, '05:00'), IST), day, 15, false)).toBe(60);
    expect(earlyBy(minutesFrom(D, at(NEXT, '06:30'), IST), day, 15, false)).toBe(0);
  });

  it('treats a shift ending at midnight as overnight', () => {
    expect(isOvernight({ startTime: '16:00', endTime: '00:00' })).toBe(true);
    expect(isOvernight({ startTime: '00:00', endTime: '08:00' })).toBe(false);
    expect(isOvernight(DEFAULT_SCHEDULE)).toBe(false);
  });
});

describe('overnightClose', () => {
  it('stays open four hours past the end and records the scheduled end', () => {
    expect(overnightClose(night, D, at(D, '22:00'), IST)).toEqual({ closesAt: at(NEXT, '10:00'), recordedEnd: at(NEXT, '06:00') });
    expect(overnightClose(night, D, at(D, '18:00'), IST)).not.toBeNull();
    expect(overnightClose(night, D, at(NEXT, '02:00'), IST)).not.toBeNull();
  });

  it('never carries a day shift, or daytime work by a night worker, past midnight', () => {
    expect(overnightClose(DEFAULT_SCHEDULE, D, at(D, '09:00'), IST)).toBeNull();
    expect(overnightClose(DEFAULT_SCHEDULE, D, at(D, '23:50'), IST)).toBeNull();
    expect(overnightClose(night, D, at(D, '17:59'), IST)).toBeNull();
  });
});

describe('shiftDay', () => {
  const session = open(at(D, '22:00'));

  it('always uses the calendar day for a day shift', () => {
    expect(shiftDay(DEFAULT_SCHEDULE, at(NEXT, '00:01'), IST, open(at(D, '09:00')))).toBe(NEXT);
    expect(shiftDay(DEFAULT_SCHEDULE, at(D, '23:59'), IST, null)).toBe(D);
  });

  it('stays on the start day until the shift ends, clocked in or not', () => {
    expect(shiftDay(night, at(D, '23:59'), IST, null)).toBe(D);
    expect(shiftDay(night, at(NEXT, '00:00'), IST, null)).toBe(D);
    expect(shiftDay(night, at(NEXT, '05:59'), IST, null)).toBe(D);
    expect(shiftDay(night, at(NEXT, '06:00'), IST, null)).toBe(NEXT);
  });

  it('keeps a clocked-in session current until the margin passes, then moves on', () => {
    expect(shiftDay(night, at(NEXT, '09:59'), IST, session)).toBe(D);
    expect(shiftDay(night, at(NEXT, '10:00'), IST, session)).toBe(NEXT);
    expect(shiftDay(night, at(NEXT, '06:05'), IST, { ...session, checkOut: at(NEXT, '06:04') })).toBe(D);
    expect(shiftDay(night, at(NEXT, '07:00'), IST, open(at(D, '09:00')))).toBe(NEXT);
  });

  it('gives a shift ending at midnight its margin too', () => {
    const evening = { startTime: '16:00', endTime: '00:00' };
    expect(shiftDay(evening, at(NEXT, '00:10'), IST, open(at(D, '16:00')))).toBe(D);
    expect(shiftDay(evening, at(NEXT, '00:10'), IST, null)).toBe(NEXT);
  });

  it('follows the org time zone, not UTC', () => {
    expect(shiftDay(night, new Date('2026-12-17T04:00:00Z'), NEW_YORK, null)).toBe(D);
    expect(shiftDay(night, new Date('2026-12-17T10:59:00Z'), NEW_YORK, null)).toBe(D);
    expect(shiftDay(night, new Date('2026-12-17T11:00:00Z'), NEW_YORK, null)).toBe(NEXT);
  });
});

describe('shiftIsOver', () => {
  it('settles day shifts from midnight and overnight ones from their end', () => {
    expect(shiftIsOver(DEFAULT_SCHEDULE, D, at(D, '23:59'), IST)).toBe(false);
    expect(shiftIsOver(DEFAULT_SCHEDULE, D, at(NEXT, '00:00'), IST)).toBe(true);
    expect(shiftIsOver(night, D, at(NEXT, '05:59'), IST)).toBe(false);
    expect(shiftIsOver(night, D, at(NEXT, '06:00'), IST)).toBe(true);
    expect(shiftIsOver(night, NEXT, at(NEXT, '12:00'), IST)).toBe(false);
  });
});

describe('scheduleProblem', () => {
  const check = (startTime: string, endTime: string, breakMinutes = 60) => scheduleProblem({ startTime, endTime, breakMinutes });

  it('accepts day and overnight shifts', () => {
    expect(check('09:00', '18:00')).toBeNull();
    expect(check('00:00', '23:59')).toBeNull();
    expect(check('22:00', '06:00')).toBeNull();
    expect(check('16:00', '08:00')).toBeNull();
  });

  it('refuses empty, over-long and all-break shifts', () => {
    expect(check('09:00', '09:00')).toMatch(/different/);
    expect(check('09:00', '06:00')).toMatch(/16 hours/);
    expect(check('22:00', '06:00', 480)).toMatch(/break/);
    expect(check('9:00', '18:00')).toMatch(/HH:MM/);
  });
});

describe('correctionSpan', () => {
  const span = (rule: ScheduleRule, a: string, b: string) => correctionSpan(rule, minutesOfDay(at(D, a), IST), minutesOfDay(at(D, b), IST));

  it('keeps day shifts within one day', () => {
    expect(span(DEFAULT_SCHEDULE, '09:00', '18:00')).toEqual({ start: 540, end: 1080 });
    expect(span(DEFAULT_SCHEDULE, '18:00', '09:00')).toEqual({ problem: 'Clock-out must be after clock-in' });
    expect(span(DEFAULT_SCHEDULE, '09:00', '09:00')).toEqual({ problem: 'Clock-out must be after clock-in' });
  });

  it('places overnight times on the right side of midnight', () => {
    expect(span(night, '22:00', '06:00')).toEqual({ start: 1320, end: 1800 });
    expect(span(night, '22:00', '23:30')).toEqual({ start: 1320, end: 1410 });
    expect(span(night, '00:30', '06:00')).toEqual({ start: 1470, end: 1800 });
    expect(span(night, '09:00', '17:00')).toEqual({ start: 540, end: 1020 });
  });

  it('limits overnight corrections like live clocking', () => {
    expect(span(night, '22:00', '10:00')).toEqual({ start: 1320, end: 2040 });
    expect(span(night, '22:00', '10:01')).toHaveProperty('problem');
    expect(span(night, '09:00', '06:00')).toHaveProperty('problem');
    expect(span(night, '02:00', '01:00')).toHaveProperty('problem');
  });
});
