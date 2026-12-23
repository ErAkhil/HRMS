import { adminState } from './admin-state.logic';

const hr = (signedIn: boolean) => ({ role: 'HR_ADMIN' as const, lastLoginAt: signedIn ? new Date() : null });

it('tells a company without admins from one whose admins never signed in', () => {
  expect(adminState([])).toBe('none');
  expect(adminState([hr(false), hr(false)])).toBe('waiting');
  expect(adminState([hr(false), hr(true)])).toBe('active');
});

it('counts a super admin as running the company even before signing in', () => {
  expect(adminState([hr(false), { role: 'SUPER_ADMIN', lastLoginAt: null }])).toBe('active');
});
