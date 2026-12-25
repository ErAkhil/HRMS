import { analyticsMonths, hiresIn, leaversIn } from './analytics.logic';

describe('analyticsMonths', () => {
  it('counts back six months from the company’s today, across a year end', () => {
    const months = analyticsMonths('2027-02-10');
    expect(months.map((m) => m.label)).toEqual(['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb']);
    expect(months[3]).toEqual({ label: 'Dec', start: '2026-12-01', end: '2027-01-01' });
    expect(months[5]).toEqual({ label: 'Feb', start: '2027-02-01', end: '2027-03-01' });
  });
});

describe('hiresIn', () => {
  it('uses whole calendar days, not the server clock', () => {
    expect(hiresIn('o1', { label: 'Dec', start: '2026-12-01', end: '2027-01-01' })).toEqual({
      orgId: 'o1', startDate: { gte: new Date('2026-12-01T00:00:00Z'), lt: new Date('2027-01-01T00:00:00Z') },
    });
  });
});

describe('leaversIn', () => {
  const dec = { label: 'Dec', start: '2026-12-01', end: '2027-01-01' };
  it('counts an end date that has passed, active or not, but not one later this month', () => {
    const where = leaversIn('o1', dec, '2026-12-25', 'Asia/Kolkata');
    expect(where.OR?.[0]).toEqual({ endDate: { gte: new Date('2026-12-01T00:00:00Z'), lt: new Date('2026-12-26T00:00:00Z') } });
    expect(where).not.toHaveProperty('isActive');
  });

  it('places old deactivations without an end date by when the account changed, in the company’s time zone', () => {
    const where = leaversIn('o1', { label: 'Nov', start: '2026-11-01', end: '2026-12-01' }, '2026-12-25', 'Asia/Kolkata');
    expect(where.OR?.[0]).toEqual({ endDate: { gte: new Date('2026-11-01T00:00:00Z'), lt: new Date('2026-12-01T00:00:00Z') } });
    expect(where.OR?.[1]).toEqual({
      isActive: false, endDate: null,
      updatedAt: { gte: new Date('2026-10-31T18:30:00Z'), lt: new Date('2026-11-30T18:30:00Z') },
    });
  });
});
