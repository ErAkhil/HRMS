import { hiddenFor, withoutHidden } from './directory-visibility.logic';

const shy = [{ id: 'shruti', managerId: 'deepa' }];

describe('hiddenFor', () => {
  it('hides people who opted out from colleagues', () => {
    expect(hiddenFor({ role: 'EMPLOYEE', employeeId: 'kavya' }, shy)).toEqual(['shruti']);
    expect(hiddenFor({ role: 'MANAGER', employeeId: 'other' }, shy)).toEqual(['shruti']);
  });

  it('shows them to HR, super admins, their own manager and themselves', () => {
    expect(hiddenFor({ role: 'HR_ADMIN', employeeId: 'hr' }, shy)).toEqual([]);
    expect(hiddenFor({ role: 'SUPER_ADMIN', employeeId: null }, shy)).toEqual([]);
    expect(hiddenFor({ role: 'MANAGER', employeeId: 'deepa' }, shy)).toEqual([]);
    expect(hiddenFor({ role: 'EMPLOYEE', employeeId: 'shruti' }, shy)).toEqual([]);
  });
});

describe('withoutHidden', () => {
  it('drops hidden people and hangs their reports under the nearest visible manager', () => {
    const rows = [
      { id: 'ceo', managerId: null }, { id: 'mid', managerId: 'ceo' }, { id: 'low', managerId: 'mid' }, { id: 'x', managerId: 'low' },
    ];
    expect(withoutHidden(rows, ['mid', 'low'])).toEqual([{ id: 'ceo', managerId: null }, { id: 'x', managerId: 'ceo' }]);
    expect(withoutHidden(rows, ['ceo'])).toEqual([{ id: 'mid', managerId: null }, rows[2], rows[3]]);
    expect(withoutHidden(rows, [])).toBe(rows);
  });
});
