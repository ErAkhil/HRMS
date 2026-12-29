import type { TaxPeopleFilters } from "@/lib/actions/tax-types";

export function taxPeopleHref({ page = 1, fy, search }: TaxPeopleFilters) {
  const params = new URLSearchParams({ fy: String(fy) });
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  return `/payroll/tax-people?${params}`;
}
