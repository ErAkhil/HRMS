export type LeaveTab = "open" | "calendar" | "history";

export function leaveTabParam(value: string | string[] | undefined): LeaveTab {
  return value === "calendar" || value === "history" ? value : "open";
}

export function leaveListHref({ tab = "open", page = 1 }: { tab?: LeaveTab; page?: number }) {
  const params = new URLSearchParams();
  if (tab !== "open") params.set("tab", tab);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/leave${query ? `?${query}` : ""}`;
}
