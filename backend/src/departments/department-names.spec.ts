import { deleteRefusal, sameName } from './department-names';

describe('department names', () => {
  it('match whatever the case or spacing, apart from the department itself', () => {
    expect(sameName('o1', ' engineering ', 'd1')).toEqual({ orgId: 'o1', name: { equals: 'engineering', mode: 'insensitive' }, id: { not: 'd1' } });
  });
});

describe('deleteRefusal', () => {
  it('refuses while active people or announcements point at the department', () => {
    expect(deleteRefusal('Sales', 2, 0)).toMatch(/2 active employees/);
    expect(deleteRefusal('Sales', 0, 1)).toMatch(/1 announcement is aimed/);
    expect(deleteRefusal('Sales', 0, 0)).toBeNull();
  });
});
