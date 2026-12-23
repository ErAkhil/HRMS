import type { KudosBadge } from "@/lib/actions/recognition";

export const BADGES: { value: KudosBadge; label: string; style: string }[] = [
  { value: "TEAM_PLAYER", label: "Team player", style: "badge-info" },
  { value: "PROBLEM_SOLVER", label: "Problem solver", style: "badge-ai" },
  { value: "EXTRA_MILE", label: "Extra mile", style: "badge-success" },
  { value: "CUSTOMER_HERO", label: "Customer hero", style: "badge-warning" },
  { value: "LEADERSHIP", label: "Leadership", style: "badge-gray" },
  { value: "INNOVATION", label: "Innovation", style: "badge-pro" },
];

export const badgeOf = (value: KudosBadge) => BADGES.find((b) => b.value === value) ?? BADGES[0];

export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function recognitionHref({ page = 1, month }: { page?: number; month?: string }) {
  const params = new URLSearchParams();
  if (month) params.set("month", month);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/recognition${query ? `?${query}` : ""}`;
}
