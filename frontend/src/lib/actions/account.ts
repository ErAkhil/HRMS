"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth } from "@/lib/session";
import { api } from "@/lib/api-client";
import { unstable_update } from "@/auth";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(72),
});

type Tokens = { accessToken: string; refreshToken: string };

export type AccountActionResult = { ok: true } | { ok: false; error: string };

export type EmailDigestFrequency = "daily" | "weekly" | "none";

export interface UserPreferences {
  emailDigest: EmailDigestFrequency;
  notifications: {
    pushEnabled: boolean;
    leaveApprovals: boolean;
    performanceReviews: boolean;
    taskAssignments: boolean;
    meetingReminders: boolean;
  };
  privacy: {
    showOnlineStatus: boolean;
    showInDirectory: boolean;
    allowHrAnalytics: boolean;
  };
}

const DEFAULT_PREFERENCES: UserPreferences = {
  emailDigest: "daily",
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

// The backend revokes every existing token when the password changes or sessions are signed out,
// so the fresh pair it returns must be written into this device's session cookie.
async function adoptTokens(tokens: Tokens) {
  await unstable_update({ tokens });
}

// Returns the error instead of throwing: Next.js redacts thrown server-action messages in production,
// and the user needs to see e.g. "Current password is incorrect".
export async function changePassword(data: z.infer<typeof changePasswordSchema>): Promise<AccountActionResult> {
  await requireAuth();
  const parsed = changePasswordSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "New password must be 8–72 characters" };

  let tokens: Tokens;
  try {
    tokens = await api.post<Tokens>("/auth/change-password", parsed.data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not change the password" };
  }
  await adoptTokens(tokens);
  return { ok: true };
}

export async function signOutOtherDevices(): Promise<AccountActionResult> {
  await requireAuth();
  let tokens: Tokens;
  try {
    tokens = await api.post<Tokens>("/auth/logout-all");
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not sign out other devices" };
  }
  await adoptTokens(tokens);
  return { ok: true };
}

export async function getUserPreferences(): Promise<UserPreferences> {
  await requireAuth();
  try {
    return await api.get<UserPreferences>("/auth/preferences");
  } catch (err) {
    unstable_rethrow(err);
    return DEFAULT_PREFERENCES;
  }
}

export async function updateUserPreferences(patch: {
  emailDigest?: EmailDigestFrequency;
  notifications?: Partial<UserPreferences["notifications"]>;
  privacy?: Partial<UserPreferences["privacy"]>;
}): Promise<{ ok: true; preferences: UserPreferences } | { ok: false; error: string }> {
  await requireAuth();
  try {
    const preferences = await api.patch<UserPreferences>("/auth/preferences", patch);
    return { ok: true, preferences };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not save preferences" };
  }
}
