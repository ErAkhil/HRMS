"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type OrgSettings = { timezone: string; workDays: number[]; hrEmail: string | null };

export async function getOrgSettings(): Promise<OrgSettings> {
  await requireAuth();
  try {
    return await api.get<OrgSettings>("/organizations/me/settings");
  } catch (err) {
    throw toActionError(err);
  }
}

const settingsSchema = z.object({
  timezone: z.string().min(1).max(64),
  workDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  hrEmail: z.union([z.email(), z.literal("")]),
});

export type SaveSettingsResult = { ok: true } | { ok: false; error: string };

export async function updateOrgSettings(data: z.infer<typeof settingsSchema>): Promise<SaveSettingsResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = settingsSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Check the time zone, working days and HR email" };

  try {
    await api.patch<OrgSettings>("/organizations/me/settings", {
      ...parsed.data,
      hrEmail: parsed.data.hrEmail === "" ? null : parsed.data.hrEmail,
    });
    revalidatePath("/pages/settings");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not save settings" };
  }
}
