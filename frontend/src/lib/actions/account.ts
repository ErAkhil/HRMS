"use server";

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
    return { ok: false, error: err instanceof Error ? err.message : "Could not sign out other devices" };
  }
  await adoptTokens(tokens);
  return { ok: true };
}
