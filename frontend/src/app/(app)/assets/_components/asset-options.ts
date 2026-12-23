import type { AssetCategory, AssetFilters, AssetStatus } from "@/lib/actions/assets";

export const CATEGORY_LABEL: Record<AssetCategory, string> = {
  LAPTOP: "Laptop",
  MONITOR: "Monitor",
  PHONE: "Phone",
  ACCESSORY: "Accessory",
  ID_CARD: "ID card",
  FURNITURE: "Furniture",
  OTHER: "Other",
};

export const STATUS_LABEL: Record<AssetStatus, string> = {
  AVAILABLE: "Available",
  ASSIGNED: "Assigned",
  IN_REPAIR: "In repair",
  RETIRED: "Retired",
  LOST: "Lost",
};

export const STATUS_BADGE: Record<AssetStatus, string> = {
  AVAILABLE: "badge-success",
  ASSIGNED: "badge-info",
  IN_REPAIR: "badge-warning",
  RETIRED: "badge-gray",
  LOST: "badge-error",
};

export const CATEGORIES = Object.keys(CATEGORY_LABEL) as AssetCategory[];
export const STATUSES = Object.keys(STATUS_LABEL) as AssetStatus[];

export const asCategory = (value: unknown) => CATEGORIES.find((c) => c === value);
export const asStatus = (value: unknown) => STATUSES.find((s) => s === value);

export function assetsListHref({ page = 1, status, category, search, heldByFormer }: AssetFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  if (heldByFormer) params.set("heldByFormer", "true");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/assets${query ? `?${query}` : ""}`;
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();

export function formatDay(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatMoment(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
