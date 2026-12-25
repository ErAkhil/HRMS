"use server";

import { requireAuth } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";
import type { Page } from "@/lib/paging";

export type MeetingEmployee = {
  id: string;
  name: string;
  avatarUrl: string | null;
  title: string;
  department: string | null;
};

export type SerializedMeeting = {
  id: string;
  title: string;
  type: string;
  scheduledAt: string;
  durationMins: number;
  platform: string;
  meetingUrl: string | null;
  agenda: string | null;
  participants: { id: string; name: string; avatarUrl: string | null }[];
  isLive: boolean;
  isPast: boolean;
};

const createMeetingSchema = z.object({
  title: z.string().min(1, "Title required"),
  type: z.string().min(1),
  date: z.string().min(1, "Date required"),
  time: z.string().min(1, "Time required"),
  durationMins: z.coerce.number().int().positive(),
  platform: z.string().min(1),
  meetingUrl: z.string().url().regex(/^https?:\/\//i, "The meeting link must start with http:// or https://").optional().or(z.literal("")),
  agenda: z.string().optional(),
  participantIds: z.array(z.string()).min(1, "Add at least one participant"),
});

export async function getMeetingEmployees(): Promise<MeetingEmployee[]> {
  await requireAuth();
  return api.get<MeetingEmployee[]>("/meetings/employees");
}

export type MeetingTab = "upcoming" | "live" | "past";
export type MeetingCounts = Record<MeetingTab, number>;
/** `total` is the count of the chosen tab; `counts` has every tab. */
export type MeetingPage = Page<SerializedMeeting> & { counts: MeetingCounts };
export type MeetingFilters = { when?: MeetingTab; page?: number; pageSize?: number };

/** One page of the meetings this user may see: upcoming soonest first, past newest first. */
export async function getMeetings(filters: MeetingFilters = {}): Promise<MeetingPage> {
  await requireAuth();
  const params = new URLSearchParams({ when: filters.when ?? "upcoming", page: String(filters.page ?? 1) });
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  return api.get<MeetingPage>(`/meetings?${params}`);
}

/** Today's meetings, in the company's time zone. */
export async function countMeetingsToday(): Promise<number> {
  await requireAuth();
  const { count } = await api.get<{ count: number }>("/meetings/count");
  return count;
}

export async function createMeeting(data: {
  title: string;
  type: string;
  date: string;
  time: string;
  durationMins: number;
  platform: string;
  meetingUrl?: string;
  agenda?: string;
  participantIds: string[];
}): Promise<ActionResult> {
  await requireAuth();

  const parsed = createMeetingSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  try {
    await api.post<unknown>("/meetings", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to schedule meeting");
  }
  revalidatePath("/collaboration/meetings");
  return { ok: true };
}
