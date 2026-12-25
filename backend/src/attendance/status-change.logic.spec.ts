import { manualNote, punctualityFor, statusChangeProblem } from './status-change.logic';

const base = { today: '2026-12-25', startDay: '2026-01-10', lastDay: null, name: 'Nikhil Reddy' };

describe('statusChangeProblem', () => {
  it('refuses future days', () => {
    expect(statusChangeProblem({ ...base, day: '2030-01-07' })).toMatch(/future/);
    expect(statusChangeProblem({ ...base, day: '2026-12-26' })).toMatch(/future/);
  });

  it('refuses days before the start date or after the last working day', () => {
    expect(statusChangeProblem({ ...base, day: '2019-01-01' })).toBe("That day is before Nikhil Reddy's start date (2026-01-10)");
    expect(statusChangeProblem({ ...base, lastDay: '2026-12-20', day: '2026-12-21' })).toMatch(/after Nikhil Reddy's last working day/);
  });

  it('allows today and past days within employment', () => {
    expect(statusChangeProblem({ ...base, day: '2026-12-25' })).toBeNull();
    expect(statusChangeProblem({ ...base, day: '2026-01-10' })).toBeNull();
  });
});

describe('punctualityFor', () => {
  const row = { employeeId: 'e1', lateMinutes: 292, earlyMinutes: 5, overBreakMinutes: 10 };
  it('strips colleagues\u2019 minutes', () => {
    expect(punctualityFor(row, new Set(['me']))).toEqual({ lateMinutes: null, earlyMinutes: null, overBreakMinutes: null });
  });
  it('keeps them for the person or their manager', () => {
    expect(punctualityFor(row, new Set(['e1']))).toEqual({ lateMinutes: 292, earlyMinutes: 5, overBreakMinutes: 10 });
  });
});

describe('manualNote', () => {
  it('adds the marker to an existing note instead of replacing it, once', () => {
    expect(manualNote(null, 'Set manually')).toBe('Set manually');
    expect(manualNote('  ', 'Set manually')).toBe('Set manually');
    expect(manualNote('Client visit', 'Set manually')).toBe('Client visit · Set manually');
    expect(manualNote('Client visit · Set manually', 'Set manually')).toBe('Client visit · Set manually');
  });
});
