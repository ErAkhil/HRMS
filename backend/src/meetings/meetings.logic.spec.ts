import { MAX_MEETING_MINS, clashes, dayWindow, earliestLiveStart, isLive, isPast, isWebLink, startsInPast, tabFilter, tabOrder } from './meetings.logic';

const now = new Date('2026-12-23T10:00:00Z');
const meeting = (startedMinsAgo: number, durationMins: number) => ({ scheduledAt: new Date(now.getTime() - startedMinsAgo * 60_000), durationMins });

it('today is the company’s day, not the server’s', () => {
  expect(dayWindow('Asia/Kolkata', new Date('2026-12-22T20:00:00Z'))).toEqual({ gte: new Date('2026-12-22T18:30:00Z'), lt: new Date('2026-12-23T18:30:00Z') });
  expect(dayWindow('America/New_York', now)).toEqual({ gte: new Date('2026-12-23T05:00:00Z'), lt: new Date('2026-12-24T05:00:00Z') });
});

describe('meeting times', () => {
  it.each([
    ['starts later', meeting(-1, 30), false, false],
    ['starts now', meeting(0, 30), true, false],
    ['is in its last minute', meeting(29, 30), true, false],
    ['ends now', meeting(30, 30), false, true],
  ])('a meeting that %s', (_name, m, live, past) => {
    expect(isLive(m, now)).toBe(live);
    expect(isPast(m, now)).toBe(past);
  });

  it('looks back as far as the longest meeting, but never more than a day', () => {
    expect(earliestLiveStart(120, now)).toEqual(new Date('2026-12-23T08:00:00Z'));
    expect(earliestLiveStart(2_147_483_647, now)).toEqual(new Date('2026-12-22T10:00:00Z'));
  });

  it('ends an over-long old meeting at the limit, so it is never live forever', () => {
    const long = meeting(MAX_MEETING_MINS + 1, 2_147_483_647);
    expect(isLive(long, now)).toBe(false);
    expect(isPast(long, now)).toBe(true);
    expect(isLive(meeting(MAX_MEETING_MINS - 1, 2_147_483_647), now)).toBe(true);
  });
});

describe('meeting tabs', () => {
  it('put every meeting in exactly one tab', () => {
    expect(tabFilter('upcoming', now, ['m1'])).toEqual({ scheduledAt: { gt: now } });
    expect(tabFilter('live', now, ['m1'])).toEqual({ id: { in: ['m1'] } });
    expect(tabFilter('past', now, ['m1'])).toEqual({ scheduledAt: { lte: now }, id: { notIn: ['m1'] } });
  });

  it('show the next meeting first, and past ones newest first', () => {
    expect(tabOrder('upcoming')).toEqual([{ scheduledAt: 'asc' }, { id: 'asc' }]);
    expect(tabOrder('past')).toEqual([{ scheduledAt: 'desc' }, { id: 'desc' }]);
  });
});

describe('booking rules', () => {
  it('refuses a start more than the grace before now', () => {
    expect(startsInPast(new Date(now.getTime() - 4 * 60_000), now)).toBe(false);
    expect(startsInPast(new Date(now.getTime() - 6 * 60_000), now)).toBe(true);
  });

  it('counts overlapping meetings as a clash, back-to-back ones not', () => {
    expect(clashes(meeting(0, 30), meeting(-29, 30))).toBe(true);
    expect(clashes(meeting(0, 30), meeting(-30, 30))).toBe(false);
    expect(clashes(meeting(10, 60), meeting(0, 5))).toBe(true);
  });

  it.each([
    ['https://zoom.us/j/1', true],
    ['http://intranet/meet', true],
    ['javascript:alert(1)', false],
    ['data:text/html,x', false],
    ['JaVaScRiPt:alert(1)', false],
    ['not a url', false],
    [null, false],
  ])('treats %s as a web link: %s', (url, ok) => {
    expect(isWebLink(url)).toBe(ok);
  });
});
