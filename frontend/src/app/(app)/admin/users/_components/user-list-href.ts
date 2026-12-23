import type { UserFilters } from "@/lib/actions/admin";

export function userListHref({ page = 1, search, role }: UserFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (role) params.set("role", role);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/users${query ? `?${query}` : ""}`;
}
