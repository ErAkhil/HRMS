import type { MeetingFilters, MeetingTab } from "@/lib/actions/meetings";

export const MEETING_TABS: readonly MeetingTab[] = ["upcoming", "live", "past"];

export const meetingTabParam = (value: string | string[] | undefined): MeetingTab =>
  MEETING_TABS.find((tab) => tab === value) ?? "upcoming";

export function meetingListHref({ when = "upcoming", page = 1 }: MeetingFilters) {
  const params = new URLSearchParams();
  if (when !== "upcoming") params.set("when", when);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/collaboration/meetings${query ? `?${query}` : ""}`;
}
