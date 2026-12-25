import { checkImport, isDay, type ImportContext, type ImportRow } from './employee-import.logic';

const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
  takenEmails: new Set(['taken@x.com']),
  activeEmployees: new Map([['boss@x.com', 'b1']]),
  departments: new Map([['sales', 'd1']]),
  isOwnerEmail: (email) => email === 'owner@x.com',
  today: '2026-12-23',
  ...over,
});
const row = (email: string, extra: ImportRow = {}): ImportRow => ({ firstName: 'A', email, ...extra });
const errorsOf = (rows: ImportRow[], c = ctx()) => checkImport(rows, c).results.map((r) => r.errors);

describe('checkImport rows', () => {
  it('accepts a minimal row and fills in the defaults', () => {
    const check = checkImport([row(' New@X.com ')], ctx());
    expect(check.results).toEqual([{ line: 2, email: 'new@x.com', ok: true, errors: [] }]);
    expect(check.ordered[0]).toMatchObject({
      email: 'new@x.com', role: 'EMPLOYEE', title: 'Employee', lastName: '', joinDate: '2026-12-23', salary: 0, department: null, managerEmail: null,
    });
  });

  it.each([
    [{ firstName: '' }, /First name/],
    [{ email: '' }, /Email is required/],
    [{ email: 'not-an-email' }, /not a valid email/],
    [{ email: 'Taken@x.com' }, /already in use/],
    [{ email: 'owner@x.com' }, /reserved/],
    [{ role: 'super admin' }, /Super admins/],
    [{ role: 'boss' }, /Role must be/],
    [{ joinDate: '2026-02-30' }, /Join date/],
    [{ joinDate: '23/12/2026' }, /Join date/],
    [{ joinDate: '1800-01-01' }, /Join date cannot be before 1950/],
    [{ joinDate: '2999-01-01' }, /Join date cannot be later/],
    [{ annualSalary: '-5' }, /Annual salary/],
    [{ annualSalary: 'lots' }, /Annual salary/],
  ])('refuses %j', (extra, message) => {
    const [errors] = errorsOf([{ ...row('a@x.com'), ...extra }]);
    expect(errors.join(' ')).toMatch(message);
  });

  it('reads roles, salaries and dates the way people write them', () => {
    const check = checkImport([row('a@x.com', { role: 'hr admin', annualSalary: '85,000.50', joinDate: '2024-02-29' }), row('b@x.com', { role: 'Manager' })], ctx());
    expect(check.ordered.map((r) => [r.role, r.salary])).toEqual([['HR_ADMIN', 85000.5], ['MANAGER', 0]]);
  });

  it('marks every copy of an email used twice in the file', () => {
    const errors = errorsOf([row('a@x.com'), row('b@x.com'), row('A@x.com')]);
    expect(errors[0]).toEqual(['This email appears more than once in the file (lines 2, 4)']);
    expect(errors[1]).toEqual([]);
    expect(errors[2]).toHaveLength(1);
  });

  it('lists departments to create once each and matches existing ones in any case', () => {
    const check = checkImport([row('a@x.com', { department: 'SALES' }), row('b@x.com', { department: 'Ops' }), row('c@x.com', { department: 'ops' })], ctx());
    expect(check.newDepartments).toEqual(['Ops']);
    expect(check.summary).toEqual({ rows: 3, valid: 3, invalid: 0, newDepartments: 1 });
  });
});

describe('checkImport managers', () => {
  it('accepts an existing active employee or someone in the file, in any case', () => {
    expect(errorsOf([row('a@x.com', { managerEmail: 'BOSS@x.com' }), row('b@x.com', { managerEmail: 'a@x.com' })]).flat()).toEqual([]);
  });

  it('refuses a manager who is neither', () => {
    expect(errorsOf([row('a@x.com', { managerEmail: 'nobody@x.com' })])[0]).toEqual([
      'Manager nobody@x.com is not in this file or an active employee of this company',
    ]);
  });

  it('refuses someone as their own manager', () => {
    expect(errorsOf([row('a@x.com', { managerEmail: 'a@x.com' })])[0]).toEqual(['Someone cannot be their own manager']);
  });

  it('puts managers before their reports, however deep the chain', () => {
    const rows = [
      row('d@x.com', { managerEmail: 'c@x.com' }),
      row('c@x.com', { managerEmail: 'b@x.com' }),
      row('b@x.com', { managerEmail: 'boss@x.com' }),
      row('e@x.com'),
    ];
    expect(checkImport(rows, ctx()).ordered.map((r) => r.email)).toEqual(['b@x.com', 'c@x.com', 'd@x.com', 'e@x.com']);
  });

  it('refuses every row of a loop inside the file but not a row that merely points into it', () => {
    const errors = errorsOf([
      row('a@x.com', { managerEmail: 'b@x.com' }),
      row('b@x.com', { managerEmail: 'c@x.com' }),
      row('c@x.com', { managerEmail: 'a@x.com' }),
      row('d@x.com', { managerEmail: 'a@x.com' }),
    ]);
    expect(errors.slice(0, 3)).toEqual([0, 1, 2].map(() => ['The managers in this file form a loop']));
    expect(errors[3]).toEqual([]);
  });
});

describe('isDay', () => {
  it.each([['2026-01-31', true], ['2025-02-29', false], ['2026-13-01', false], ['2026-1-1', false]])('%s -> %s', (value, ok) => {
    expect(isDay(value)).toBe(ok);
  });
});
