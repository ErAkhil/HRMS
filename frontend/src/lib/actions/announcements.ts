"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const announcementSchema = z.object({
  title: z.string().trim().min(3, "Enter a title of at least 3 characters").max(200, "Keep the title under 200 characters"),
  body: z.string().trim().min(1, "Write the announcement").max(10_000, "Keep the announcement under 10,000 characters"),
  pinned: z.boolean(),
  requiresAck: z.boolean(),
  departmentId: z.string().max(50).nullable(),
  /** An ISO instant, converted in the browser so the reader's own time zone applies. */
  expiresAt: z.iso.datetime({ message: "Enter a valid expiry date" }).nullable(),
});

export type AnnouncementInput = z.infer<typeof announcementSchema>;

export type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  requiresAck: boolean;
  departmentId: string | null;
  departmentName: string | null;
  publishedAt: string;
  expiresAt: string | null;
  expired: boolean;
  inAudience: boolean;
  acknowledged: boolean;
  /** When the caller confirmed it, or null. */
  ackAt: string | null;
};

export type PendingPerson = { id: string; name: string; title: string; avatarUrl: string | null; department: string | null };

export type Acknowledgements = { requiresAck: boolean; audience: number; acknowledged: number; pending: Page<PendingPerson> };

/** HR gets every announcement, expired included; everyone else the live ones meant for them. Pinned first. */
export async function getAnnouncements(page = 1): Promise<Page<Announcement>> {
  await requireAuth();
  return api.get<Page<Announcement>>(`/announcements?page=${page}`);
}

export async function getPendingAckCount(): Promise<number> {
  await requireAuth();
  const { count } = await api.get<{ count: number }>("/announcements/pending-acks");
  return count;
}

export async function getAcknowledgements(id: string, page = 1): Promise<Acknowledgements> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<Acknowledgements>(`/announcements/${encodeURIComponent(id)}/acks?page=${page}`);
}

/** `acksReset` is true when an edit changed what people confirmed, so they are asked again. */
export async function saveAnnouncement(data: AnnouncementInput, id?: string): Promise<ActionResult & { acksReset?: boolean }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = announcementSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  const body = parsed.data;
  let acksReset = false;
  try {
    if (id) acksReset = (await api.patch<{ acksReset?: boolean }>(`/announcements/${encodeURIComponent(id)}`, body))?.acksReset === true;
    else await api.post<unknown>("/announcements", body);
  } catch (err) {
    return actionFailure(err, "Failed to save the announcement");
  }
  revalidatePath("/announcements");
  return { ok: true, acksReset };
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/announcements/${encodeURIComponent(id)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete the announcement");
  }
  revalidatePath("/announcements");
  return { ok: true };
}

export async function acknowledgeAnnouncement(id: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.post<unknown>(`/announcements/${encodeURIComponent(id)}/ack`);
  } catch (err) {
    return actionFailure(err, "Failed to confirm the announcement");
  }
  revalidatePath("/announcements");
  return { ok: true };
}
