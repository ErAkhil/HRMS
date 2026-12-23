import { isSetupDismissed, setupProgress, withSetupDismissed, type SetupCounts } from './setup.logic';

const empty: SetupCounts = {
  hrEmailSet: false, departments: 0, employees: 0, unmanaged: 0, leavePolicies: 0, holidaysThisYear: 0, othersSignedIn: 0,
};
const complete: SetupCounts = {
  hrEmailSet: true, departments: 2, employees: 3, unmanaged: 1, leavePolicies: 1, holidaysThisYear: 1, othersSignedIn: 1,
};
const done = (c: SetupCounts) => Object.fromEntries(setupProgress(c, false).steps.map((s) => [s.key, s.done]));

describe('setupProgress', () => {
  it('starts with nothing done, including the manager step for a company with no staff', () => {
    const p = setupProgress(empty, false);
    expect(p).toMatchObject({ doneCount: 0, total: 7, dismissed: false });
    expect(p.steps.every((s) => s.href.startsWith('/'))).toBe(true);
  });

  it('is complete at the minimums', () => {
    expect(setupProgress(complete, true)).toMatchObject({ doneCount: 7, total: 7, dismissed: true });
  });

  it('needs two departments and three employees', () => {
    expect(done({ ...complete, departments: 1, employees: 2 })).toMatchObject({ departments: false, employees: false });
  });

  it('lets only the head of the company go without a manager', () => {
    expect(done({ ...complete, unmanaged: 1 }).managers).toBe(true);
    expect(done({ ...complete, unmanaged: 2 }).managers).toBe(false);
  });

  it('counts leave policies only once HR has saved one', () => {
    expect(done({ ...complete, leavePolicies: 0 }).leavePolicies).toBe(false);
  });
});

describe('setup dismissal in preferences', () => {
  it('reads only a true flag', () => {
    expect(isSetupDismissed(null)).toBe(false);
    expect(isSetupDismissed(['setupDismissed'])).toBe(false);
    expect(isSetupDismissed({ setupDismissed: 'yes' })).toBe(false);
    expect(isSetupDismissed({ setupDismissed: true })).toBe(true);
  });

  it('keeps the other preferences when setting the flag', () => {
    const stored = { emailDigest: 'weekly', notifications: { pushEnabled: true } };
    expect(withSetupDismissed(stored, true)).toEqual({ ...stored, setupDismissed: true });
    expect(withSetupDismissed({ ...stored, setupDismissed: true }, false)).toEqual({ ...stored, setupDismissed: false });
    expect(withSetupDismissed(null, true)).toEqual({ setupDismissed: true });
  });
});
