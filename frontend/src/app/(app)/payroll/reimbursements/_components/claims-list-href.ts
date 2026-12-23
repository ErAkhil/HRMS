import type { ClaimFilters } from "@/lib/actions/reimbursements";

export function claimsListHref({ page = 1, status, category, search }: ClaimFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/payroll/reimbursements${query ? `?${query}` : ""}`;
}
