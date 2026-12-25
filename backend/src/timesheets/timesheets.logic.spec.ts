import {
  dayTotals, formatMinutes, inWeek, mondayOf, parseHours, rowsToEntries, spanDays, splitBillable, weekDays, weekEntriesProblem,
} from './timesheets.logic';

describe('week maths', () => {
  it('finds the Monday of any day, Sunday included', () => {
    expect(mondayOf('2026-12-21')).toBe('2026-12-21');
    expect(mondayOf('2026-12-23')).toBe('2026-12-21');
    expect(mondayOf('2026-12-26')).toBe('2026-12-21');
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
  });

  it('crosses months and years', () => {
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(mondayOf('2026-03-01')).toBe('2026-02-23');
  });

  it('lists the seven days, unaffected by DST changes', () => {
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    // US and EU clocks change on these Sundays; day keys must not skip or repeat.
    expect(weekDays('2026-03-02')[6]).toBe('2026-03-08');
    expect(weekDays('2026-10-19')[6]).toBe('2026-10-25');
    expect(new Set(weekDays('2026-10-19')).size).toBe(7);
  });

  it('knows which days are in a week', () => {
    expect(inWeek('2026-12-27', '2026-12-21')).toBe(true);
    expect(inWeek('2026-12-28', '2026-12-21')).toBe(false);
    expect(inWeek('2026-12-20', '2026-12-21')).toBe(false);
  });

  it('counts a span with both ends', () => {
    expect(spanDays('2026-01-01', '2026-01-01')).toBe(1);
    expect(spanDays('2026-01-01', '2026-04-03')).toBe(93);
  });
});

describe('hours typed into a cell', () => {
  it.each([['', 0], ['1.5', 90], ['1:30', 90], ['8', 480], ['0.25', 15], ['.5', 30], ['24', 1440], ['7:05', 425], [' 2 ', 120]])('reads %p as %p minutes', (text, minutes) => {
    expect(parseHours(text)).toBe(minutes);
  });

  it.each(['abc', '1:60', '1.234', '-1', '100', '.', '1:5', '1,5'])('rejects %p', (text) => {
    expect(parseHours(text)).toBeNull();
  });

  it('formats minutes as h:mm', () => {
    expect(formatMinutes(90)).toBe('1:30');
    expect(formatMinutes(0)).toBe('0:00');
    expect(formatMinutes(1440)).toBe('24:00');
    expect(formatMinutes(5)).toBe('0:05');
  });
});

describe('week entries', () => {
  const monday = '2026-12-21';
  const days = weekDays(monday);

  it('turns grid rows into one entry per filled cell', () => {
    const rows = [{ projectId: 'p1', taskId: '', billable: true, note: '  ', minutes: [60, 0, 30, 0, 0, 0, 0] }];
    expect(rowsToEntries(rows, days)).toEqual([
      { date: '2026-12-21', projectId: 'p1', taskId: null, billable: true, note: null, minutes: 60 },
      { date: '2026-12-23', projectId: 'p1', taskId: null, billable: true, note: null, minutes: 30 },
    ]);
  });

  it('totals each day', () => {
    expect(dayTotals([{ date: '2026-12-21', minutes: 60 }, { date: '2026-12-21', minutes: 30 }, { date: '2026-12-27', minutes: 5 }], days))
      .toEqual([90, 0, 0, 0, 0, 0, 5]);
  });

  it('accepts a valid week', () => {
    expect(weekEntriesProblem([{ date: '2026-12-21', minutes: 480 }, { date: '2026-12-23', minutes: 960 }], monday, '2026-12-23')).toBeNull();
  });

  it.each([
    ['a day outside the week', [{ date: '2026-12-28', minutes: 60 }], 'not in the week'],
    ['a future day', [{ date: '2026-12-24', minutes: 60 }], "can't log hours"],
    ['zero minutes', [{ date: '2026-12-21', minutes: 0 }], 'between 1 minute'],
    ['a day over 24 hours', [{ date: '2026-12-21', minutes: 1000 }, { date: '2026-12-21', minutes: 441 }], 'more than 24 hours'],
  ])('refuses %s', (_why, entries, message) => {
    expect(weekEntriesProblem(entries, monday, '2026-12-23')).toContain(message);
  });

  it('refuses days before the start date or after the last day', () => {
    const one = [{ date: '2026-12-21', minutes: 60 }];
    expect(weekEntriesProblem(one, monday, '2026-12-23', { start: '2026-12-22', end: null })).toContain('You started on 2026-12-22');
    expect(weekEntriesProblem(one, monday, '2026-12-23', { start: '2020-01-01', end: '2026-12-20' })).toContain('Your last day was 2026-12-20');
    expect(weekEntriesProblem(one, monday, '2026-12-23', { start: '2026-12-21', end: '2026-12-21' })).toBeNull();
  });

  it('splits billable minutes', () => {
    expect(splitBillable([{ billable: true, _sum: { minutes: 90 } }, { billable: false, _sum: { minutes: 30 } }, { billable: true, _sum: { minutes: null } }]))
      .toEqual({ minutes: 120, billableMinutes: 90 });
  });
});
