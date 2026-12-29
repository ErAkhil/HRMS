import type { DeclarationFilters } from "@/lib/actions/tax-types";

export function declarationsHref({ page = 1, fy, status, search }: DeclarationFilters) {
  const params = new URLSearchParams({ fy: String(fy) });
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  return `/payroll/declarations?${params}`;
}
