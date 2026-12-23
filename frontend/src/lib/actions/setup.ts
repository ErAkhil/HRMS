"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { actionFailure } from "./utils";

export type SetupStep = { key: string; title: string; done: boolean; href: string };
export type SetupProgress = { steps: SetupStep[]; doneCount: number; total: number; dismissed: boolean };
export type SetupResult = { ok: true } | { ok: false; error: string };

/** Null when the checklist can't be loaded (for example a stale session after a role change), so the dashboard just leaves it out. */
export async function getSetupProgress(): Promise<SetupProgress | null> {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  try {
    return await api.get<SetupProgress>("/setup/progress");
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

async function setDismissed(path: "dismiss" | "restore"): Promise<SetupResult> {
  await requireRole("HR_ADMIN", "SUPER_ADMIN");
  try {
    await api.post<{ dismissed: boolean }>(`/setup/${path}`, {});
  } catch (err) {
    return actionFailure(err, "Could not update the setup checklist");
  }
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function dismissSetup(): Promise<SetupResult> {
  return setDismissed("dismiss");
}

export async function restoreSetup(): Promise<SetupResult> {
  return setDismissed("restore");
}
