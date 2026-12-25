import { employmentWindow, firstSettledDay, localDayOf, settleFrom, storedDay, withinWindow } from './settle-window.logic';

const IST = 'Asia/Kolkata';
const NY = 'America/New_York';

describe('localDayOf', () => {
  it('reads an instant on the company clock only', () => {
    // 02:00 IST on the 22nd is 20:30 UTC on the 21st.
    expect(localDayOf(new Date('2026-12-21T20:30:00Z'), IST)).toBe('2026-12-22');
    // 20:00 EST on Mar 1 is 01:00 UTC on Mar 2.
    expect(localDayOf(new Date('2026-03-02T01:00:00Z'), NY)).toBe('2026-03-01');
  });
});

describe('storedDay', () => {
  it('keeps a day saved as UTC midnight on its own day in any zone', () => {
    expect(storedDay(new Date('2025-01-01T00:00:00Z'), IST)).toBe('2025-01-01');
    expect(storedDay(new Date('2025-01-01T00:00:00Z'), NY)).toBe('2025-01-01');
  });

  it('reads a saved moment on the company clock', () => {
    expect(storedDay(new Date('2026-03-02T01:00:00Z'), NY)).toBe('2026-03-01');
    expect(storedDay(new Date('2026-12-21T20:30:00Z'), IST)).toBe('2026-12-22');
  });
});

describe('firstSettledDay', () => {
  it('is the day after the company was created (org time)', () => {
    expect(firstSettledDay(new Date('2026-12-25T08:00:00Z'), IST)).toBe('2026-12-26');
    expect(firstSettledDay(new Date('2026-12-21T20:30:00Z'), IST)).toBe('2026-12-23');
    // Created at 20:00 EST on Mar 1: Mar 2 is the first full day and is settled.
    expect(firstSettledDay(new Date('2026-03-02T01:00:00Z'), NY)).toBe('2026-03-02');
  });
});

describe('settleFrom', () => {
  it('never settles a day before the company existed on the first run', () => {
    expect(settleFrom(null, '2026-12-24', '2026-11-24', '2026-12-26')).toBe('2026-12-26');
  });

  it('settles yesterday on a first run of an older company', () => {
    expect(settleFrom(null, '2026-12-24', '2026-11-24', '2025-01-02')).toBe('2026-12-24');
  });

  it('resumes after the last run but no further back than the catch-up cap', () => {
    expect(settleFrom('2026-12-20', '2026-12-24', '2026-11-24', '2025-01-02')).toBe('2026-12-21');
    expect(settleFrom('2026-01-01', '2026-12-24', '2026-11-24', '2025-01-02')).toBe('2026-11-24');
  });
});

describe('employmentWindow', () => {
  it('starts at the later of the start date and the day the account was added', () => {
    const w = employmentWindow({ startDate: new Date('2025-01-01T00:00:00Z'), endDate: null, createdAt: new Date('2026-12-25T06:00:00Z') }, IST);
    expect(w).toEqual({ from: '2026-12-25', to: null });
    expect(withinWindow('2026-12-24', w)).toBe(false);
    expect(withinWindow('2026-12-25', w)).toBe(true);
  });

  it('lets a New York hire added in the evening count from the next day', () => {
    const w = employmentWindow({ startDate: new Date('2026-03-02T00:00:00Z'), endDate: null, createdAt: new Date('2026-03-02T01:00:00Z') }, NY);
    expect(w.from).toBe('2026-03-02');
  });

  it('ends on the last working day', () => {
    const w = employmentWindow({ startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-20T00:00:00Z'), createdAt: new Date('2026-11-01T00:00:00Z') }, IST);
    expect(withinWindow('2026-12-01', w)).toBe(true);
    expect(withinWindow('2026-11-30', w)).toBe(false);
    expect(withinWindow('2026-12-21', w)).toBe(false);
  });
});
