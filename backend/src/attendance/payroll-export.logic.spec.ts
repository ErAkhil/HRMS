import { DEFAULT_SCHEDULE, expectedDay, workedMinutes } from './attendance-status.logic';
import { csvCell, csvLine, summarize, type PayrollDay } from './payroll-export.logic';

const day = (d: string, over: Partial<PayrollDay> = {}): PayrollDay => ({
  day: d, status: 'PRESENT', worked: 480, breakMinutes: 60, idleMinutes: 0, lateMinutes: 0, earlyMinutes: 0, overBreakMinutes: 0, regularized: false, autoClockedOut: false, ...over,
});
const target = (half: 'FIRST' | 'SECOND' | null) => (half ? 240 : 480);

describe('payroll summarize', () => {
  it('counts presence, leave, absence and expected hours over working days', () => {
    const s = summarize({
      workingDays: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
      days: [day('2026-12-01', { lateMinutes: 20, status: 'LATE' }), day('2026-12-02', { status: 'HALF_DAY', worked: 240 }), day('2026-12-04', { status: 'ABSENT', worked: null, breakMinutes: 0 })],
      leave: new Map([['2026-12-02', { paid: 0.5, unpaid: 0, halfOff: 'FIRST' as const }], ['2026-12-03', { paid: 0, unpaid: 1, halfOff: null }]]),
      target,
      compOffDays: 0,
    });
    expect(s).toMatchObject({ workingDays: 4, presentDays: 1.5, paidLeaveDays: 0.5, unpaidLeaveDays: 1, absentDays: 1, halfDays: 1, lateDays: 1, lateMinutes: 20 });
    // Expected: 480 (1st) + 240 (half off on 2nd) + 0 (unpaid leave 3rd) + 480 (4th) = 20 h.
    expect(s.expectedHours).toBe(20);
    expect(s.workedHours).toBe(12);
    expect(s.overtimeHours).toBe(0);
  });

  it('treats weekend work as overtime and counts comp-off, regularized and auto clock-outs', () => {
    const s = summarize({
      workingDays: ['2026-12-04'],
      days: [day('2026-12-04', { worked: 540, regularized: true, idleMinutes: 30 }), day('2026-12-05', { worked: 300, autoClockedOut: true })],
      leave: new Map(),
      target,
      compOffDays: 0.5,
    });
    expect(s.overtimeHours).toBe(6);
    expect(s).toMatchObject({ compOffDays: 0.5, regularizedDays: 1, autoClockOuts: 1, absentDays: 0, idleHours: 0.5 });
  });
});

describe('payroll present days', () => {
  it('counts present days only on working days and reports weekend work apart, a half day as half', () => {
    const s = summarize({
      workingDays: ['2026-12-18'],
      days: [day('2026-12-18'), day('2026-12-19'), day('2026-12-20', { status: 'HALF_DAY', worked: 200 })],
      leave: new Map(),
      target,
      compOffDays: 0,
    });
    expect(s).toMatchObject({ workingDays: 1, presentDays: 1, offDaysWorked: 1.5, halfDays: 0 });
    expect(s.presentDays).toBeLessThanOrEqual(s.workingDays);
  });
});

describe('payroll for overnight shifts', () => {
  it('counts expected, worked and overtime hours on the day the shift started', () => {
    const night = { ...DEFAULT_SCHEDULE, startTime: '22:00', endTime: '06:00' };
    // 22:00 on the 31st to 07:00 on the 1st, in UTC, with an hour's break.
    const worked = workedMinutes(new Date('2026-12-31T22:00:00Z'), new Date('2027-01-01T07:00:00Z'), 60);
    const s = summarize({
      workingDays: ['2026-12-30', '2026-12-31'],
      days: [day('2026-12-30', { worked: 420 }), day('2026-12-31', { worked })],
      leave: new Map(),
      target: (half) => expectedDay(night, half).target,
      compOffDays: 0,
    });
    expect(s).toMatchObject({ presentDays: 2, expectedHours: 14, workedHours: 15, overtimeHours: 1 });
  });
});

describe('csv cells', () => {
  it('neutralises formulas and quotes separators', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell(' =1+1')).toBe("' =1+1");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('Smith, Jo')).toBe('"Smith, Jo"');
    expect(csvLine(['a', null, 2])).toBe('a,,2');
  });
});
