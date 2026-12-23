import { DEFAULT_PREFERENCES, preferencesToStore, resolvePreferences } from './preferences.logic';

describe('preferences.logic', () => {
  it('returns defaults when stored preferences are null or malformed', () => {
    expect(resolvePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(resolvePreferences('bad')).toEqual(DEFAULT_PREFERENCES);
  });

  it('merges partial patches without dropping existing preferences', () => {
    const existing = {
      emailDigest: 'weekly',
      notifications: { pushEnabled: true, leaveApprovals: false },
      privacy: { showOnlineStatus: false },
    };

    const merged = resolvePreferences(existing, {
      emailDigest: 'none',
      privacy: { showInDirectory: false, showOnlineStatus: false, allowHrAnalytics: true },
    });

    expect(merged).toEqual({
      emailDigest: 'none',
      notifications: {
        pushEnabled: true,
        leaveApprovals: false,
        performanceReviews: true,
        taskAssignments: true,
        meetingReminders: true,
      },
      privacy: {
        showOnlineStatus: false,
        showInDirectory: false,
        allowHrAnalytics: true,
      },
    });
  });

  it('keeps keys that other features store in the same column', () => {
    const stored = { setupDismissed: true, emailDigest: 'weekly' };
    const next = resolvePreferences(stored, { emailDigest: 'none' });
    expect(preferencesToStore(stored, next)).toEqual({ ...DEFAULT_PREFERENCES, emailDigest: 'none', setupDismissed: true });
    expect(preferencesToStore(null, next)).toEqual(next);
  });
});
