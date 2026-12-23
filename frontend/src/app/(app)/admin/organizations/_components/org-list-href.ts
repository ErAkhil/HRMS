import type { OrgFilters } from "@/lib/actions/organizations";

export function orgListHref({ page = 1, search, plan, needsAdmin }: OrgFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (plan) params.set("plan", plan);
  if (needsAdmin) params.set("needsAdmin", "true");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/organizations${query ? `?${query}` : ""}`;
}
