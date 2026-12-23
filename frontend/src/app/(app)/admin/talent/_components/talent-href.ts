import type { TalentFilters } from "@/lib/actions/careers";

export function talentHref({ page = 1, status, area, search }: TalentFilters, id?: string) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (area) params.set("area", area);
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  if (id) params.set("id", id);
  const query = params.toString();
  return `/admin/talent${query ? `?${query}` : ""}`;
}
