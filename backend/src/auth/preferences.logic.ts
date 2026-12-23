export type EmailDigestFrequency = 'daily' | 'weekly' | 'none';

export type NotificationPreferences = {
  pushEnabled: boolean;
  leaveApprovals: boolean;
  performanceReviews: boolean;
  taskAssignments: boolean;
  meetingReminders: boolean;
};

export type PrivacyPreferences = {
  showOnlineStatus: boolean;
  showInDirectory: boolean;
  allowHrAnalytics: boolean;
};

export type UserPreferences = {
  emailDigest: EmailDigestFrequency;
  notifications: NotificationPreferences;
  privacy: PrivacyPreferences;
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  emailDigest: 'daily',
  notifications: {
    pushEnabled: false,
    leaveApprovals: true,
    performanceReviews: true,
    taskAssignments: true,
    meetingReminders: true,
  },
  privacy: {
    showOnlineStatus: true,
    showInDirectory: true,
    allowHrAnalytics: true,
  },
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function pickBool(source: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const val = source[key];
  return typeof val === 'boolean' ? val : fallback;
}

function resolveDigest(candidate: unknown): EmailDigestFrequency {
  if (candidate === 'daily' || candidate === 'weekly' || candidate === 'none') return candidate;
  return DEFAULT_PREFERENCES.emailDigest;
}

function mergeNotifications(
  base: NotificationPreferences,
  raw: unknown,
): NotificationPreferences {
  const src = asRecord(raw);
  return {
    pushEnabled: pickBool(src, 'pushEnabled', base.pushEnabled),
    leaveApprovals: pickBool(src, 'leaveApprovals', base.leaveApprovals),
    performanceReviews: pickBool(src, 'performanceReviews', base.performanceReviews),
    taskAssignments: pickBool(src, 'taskAssignments', base.taskAssignments),
    meetingReminders: pickBool(src, 'meetingReminders', base.meetingReminders),
  };
}

function mergePrivacy(base: PrivacyPreferences, raw: unknown): PrivacyPreferences {
  const src = asRecord(raw);
  return {
    showOnlineStatus: pickBool(src, 'showOnlineStatus', base.showOnlineStatus),
    showInDirectory: pickBool(src, 'showInDirectory', base.showInDirectory),
    allowHrAnalytics: pickBool(src, 'allowHrAnalytics', base.allowHrAnalytics),
  };
}

export function resolvePreferences(
  stored: unknown,
  patch?: Partial<UserPreferences>,
): UserPreferences {
  const baseObj = asRecord(stored);
  const baseNotif = mergeNotifications(DEFAULT_PREFERENCES.notifications, baseObj.notifications);
  const basePrivacy = mergePrivacy(DEFAULT_PREFERENCES.privacy, baseObj.privacy);

  return {
    emailDigest: resolveDigest(patch?.emailDigest ?? baseObj.emailDigest),
    notifications: patch?.notifications ? mergeNotifications(baseNotif, patch.notifications) : baseNotif,
    privacy: patch?.privacy ? mergePrivacy(basePrivacy, patch.privacy) : basePrivacy,
  };
}

/** What to store after a change: other features keep their own keys in the same column (e.g. setupDismissed). */
export function preferencesToStore(stored: unknown, next: UserPreferences): Record<string, unknown> {
  return { ...asRecord(stored), ...next };
}
