"use server";

import { z } from "zod";
import { requireAuth } from "@/lib/session";
import { api } from "@/lib/api-client";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(72),
});

export type ChangePasswordResult = { ok: true } | { ok: false; error: string };

// Returns the error instead of throwing: Next.js redacts thrown server-action messages in production,
// and the user needs to see e.g. "Current password is incorrect".
export async function changePassword(data: z.infer<typeof changePasswordSchema>): Promise<ChangePasswordResult> {
  await requireAuth();
  const parsed = changePasswordSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "New password must be 8–72 characters" };

  try {
    await api.post<void>("/auth/change-password", parsed.data);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not change the password" };
  }
}
