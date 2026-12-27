import { editRefusal, managerAssignRefusal, salaryChangeDetails, startDateRefusal } from './employee-edit.logic';

const HR = { employeeId: 'hr', role: 'HR_ADMIN' as const };
const SA = { employeeId: 'sa', role: 'SUPER_ADMIN' as const };
const target = (over: Partial<{ id: string; managerId: string | null; salary: number; role: 'EMPLOYEE' | 'HR_ADMIN' | 'SUPER_ADMIN' }> = {}) =>
  ({ id: 'e1', managerId: 'm1', salary: 50_000, role: 'EMPLOYEE' as const, ...over });

describe('startDateRefusal', () => {
  const today = '2026-12-25';
  it.each(['2026-12-25', '1950-01-01', '2028-12-25', '2001-02-28'])('accepts %s', (d) => expect(startDateRefusal(d, today)).toBeNull());
  it.each(['tomorrow', '2026-13-01', '2026-02-30', '26-01-01', ''])('refuses the badly written %p', (d) =>
    expect(startDateRefusal(d, today)).toMatch(/YYYY-MM-DD/));
  it('refuses dates before 1950 and years ahead', () => {
    expect(startDateRefusal('1800-01-01', today)).toMatch(/before 1950/);
    expect(startDateRefusal('2999-01-01', today)).toMatch(/later than/);
  });
});

describe('editRefusal', () => {
  it('lets HR edit other people, salary and manager included', () => {
    expect(editRefusal(target(), HR, { salary: 60_000, managerId: 'm2' })).toBeNull();
  });

  it('refuses a change to your own salary or manager, but allows other own edits', () => {
    const me = target({ id: 'hr' });
    expect(editRefusal(me, HR, { salary: 99_999_999 })).toMatch(/own salary/);
    expect(editRefusal(me, HR, { salary: 50_000, managerId: 'x' })).toMatch(/own manager/);
    expect(editRefusal(me, HR, { salary: 50_000, managerId: 'm1' })).toBeNull();
    expect(editRefusal(me, HR, { salary: 50_000.001 })).toBeNull();
    expect(editRefusal(target({ id: 'sa', role: 'SUPER_ADMIN' }), SA, { salary: 1 })).toMatch(/own salary/);
  });

  it("lets only the company's sole admin set their own pay, whatever it was", () => {
    expect(editRefusal(target({ id: 'hr', salary: 0 }), HR, { salary: 80_000 })).toMatch(/own salary/);
    expect(editRefusal(target({ id: 'hr', salary: 0 }), HR, { salary: 80_000 }, true)).toBeNull();
    expect(editRefusal(target({ id: 'hr', salary: 50_000 }), HR, { salary: 80_000 }, true)).toBeNull();
    expect(editRefusal(target({ id: 'hr' }), HR, { salary: 50_000, managerId: 'x' }, true)).toMatch(/own manager/);
  });

  it("refuses HR any edit of a super admin's record", () => {
    expect(editRefusal(target({ role: 'SUPER_ADMIN' }), HR, { salary: 50_000 })).toMatch(/super admin/);
    expect(editRefusal(target({ role: 'SUPER_ADMIN' }), SA, { salary: 70_000 })).toBeNull();
  });
});

describe('managerAssignRefusal', () => {
  it('refuses moving yourself or, for HR, a super admin', () => {
    expect(managerAssignRefusal([{ id: 'hr', role: 'HR_ADMIN' }], HR)).toMatch(/own manager/);
    expect(managerAssignRefusal([{ id: 'x', role: 'SUPER_ADMIN' }], HR)).toMatch(/super admin/);
    expect(managerAssignRefusal([{ id: 'x', role: 'SUPER_ADMIN' }], SA)).toBeNull();
    expect(managerAssignRefusal([{ id: 'x', role: 'EMPLOYEE' }], HR)).toBeNull();
  });
});

describe('salaryChangeDetails', () => {
  it('describes old and new, and nothing when unchanged', () => {
    expect(salaryChangeDetails(50_000, 60_000)).toBe('Annual salary 50,000.00 → 60,000.00');
    expect(salaryChangeDetails(50_000, 50_000)).toBeNull();
  });

  it('names the day a change dated ahead or back takes effect', () => {
    expect(salaryChangeDetails(50_000, 60_000, '2027-01-01')).toBe('Annual salary 50,000.00 → 60,000.00 from 2027-01-01');
  });
});
