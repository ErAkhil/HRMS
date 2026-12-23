import { audienceOf, isExpired, isInAudience, visibleTo } from './announcements.logic';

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
