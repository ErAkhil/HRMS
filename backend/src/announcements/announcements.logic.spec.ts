import { audienceOf, expiryRefusal, isExpired, isInAudience, resetsAcks, visibleTo } from './announcements.logic';

const now = new Date('2026-12-23T10:00:00Z');

describe('announcement audience', () => {
  it('reaches everyone for a company-wide one, only the department otherwise', () => {
    const sales = { orgId: 'o1', departmentId: 'sales', expiresAt: null };
    expect(isInAudience({ ...sales, departmentId: null }, { orgId: 'o1', departmentId: 'support' })).toBe(true);
    expect(isInAudience(sales, { orgId: 'o1', departmentId: 'sales' })).toBe(true);
    expect(isInAudience(sales, { orgId: 'o1', departmentId: 'support' })).toBe(false);
    expect(isInAudience(sales, { orgId: 'o1', departmentId: null })).toBe(false);
    expect(isInAudience({ ...sales, departmentId: null }, { orgId: 'o2', departmentId: null })).toBe(false);
  });

  it('shows someone without a department only company-wide ones', () => {
    expect(visibleTo({ orgId: 'o1', departmentId: null }, now).OR).toEqual([{ departmentId: null }]);
  });

  it('counts active people of the company or department', () => {
    expect(audienceOf({ orgId: 'o1', departmentId: null })).toEqual({ orgId: 'o1', isActive: true });
    expect(audienceOf({ orgId: 'o1', departmentId: 'd' })).toEqual({ orgId: 'o1', isActive: true, departmentId: 'd' });
  });

  it('expires at the expiry instant', () => {
    expect(isExpired({ expiresAt: now }, now)).toBe(true);
    expect(isExpired({ expiresAt: null }, now)).toBe(false);
    expect(isExpired({ expiresAt: new Date(now.getTime() + 1) }, now)).toBe(false);
  });
});

describe('editing an announcement', () => {
  const v1 = { title: 'Policy', body: 'v1', requiresAck: true };

  it('clears confirmations when the text or title of a confirmed policy changes', () => {
    expect(resetsAcks(v1, { ...v1, body: 'v2' })).toBe(true);
    expect(resetsAcks(v1, { ...v1, title: 'Policy 2' })).toBe(true);
  });

  it('clears them when confirmation is switched back on, keeps them otherwise', () => {
    expect(resetsAcks({ ...v1, requiresAck: false }, v1)).toBe(true);
    expect(resetsAcks(v1, v1)).toBe(false);
    expect(resetsAcks(v1, { ...v1, body: 'v2', requiresAck: false })).toBe(false);
  });

  it('allows keeping a past expiry, but a changed one must be ahead', () => {
    const past = new Date(now.getTime() - 60_000);
    expect(expiryRefusal(past, new Date(past), now)).toBeNull();
    expect(expiryRefusal(null, past, now)).toMatch('future');
    expect(expiryRefusal(new Date(now.getTime() + 1), past, now)).toMatch('future');
    expect(expiryRefusal(past, null, now)).toBeNull();
    expect(expiryRefusal(null, new Date(now.getTime() + 60_000), now)).toBeNull();
  });
});
