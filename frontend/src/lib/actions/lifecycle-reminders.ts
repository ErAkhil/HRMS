"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type LifecycleReminderSettings = { enabled: boolean; available: boolean };
export type LifecycleResult = { ok: true; message: string } | { ok: false; error: string };

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}

export async function getLifecycleReminders(): Promise<LifecycleReminderSettings> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<LifecycleReminderSettings>("/onboarding/reminders");
  } catch (err) {
    throw toActionError(err);
  }
}

export async function setLifecycleReminders(enabled: boolean): Promise<LifecycleResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return { ok: false, error: "Invalid setting" };
  try {
    await api.patch<LifecycleReminderSettings>("/onboarding/reminders", { enabled: parsed.data });
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the reminder setting") };
  }
  revalidatePath("/pages/settings");
  return { ok: true, message: parsed.data ? "Onboarding and offboarding reminders turned on" : "Reminders turned off" };
}

export async function runLifecycleReminders(): Promise<LifecycleResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    const r = await api.post<{ sent: number; skipped: number; disabled: boolean }>("/onboarding/reminders/run", {});
    if (r.disabled) return { ok: false, error: "Turn reminders on first" };
    return { ok: true, message: r.sent ? `Sent ${r.sent} reminder${r.sent === 1 ? "" : "s"}` : r.skipped ? "Today's reminders were already sent" : "Nothing needs a reminder today" };
  } catch (err) {
    return { ok: false, error: message(err, "Could not send reminders") };
  }
}
