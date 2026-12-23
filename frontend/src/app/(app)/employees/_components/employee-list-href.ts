import type { EmployeeFilters } from "@/lib/actions/employees";

export function employeeListHref({ page = 1, search, departmentId, sort }: EmployeeFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (departmentId) params.set("dept", departmentId);
  if (sort === "newest") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/employees${query ? `?${query}` : ""}`;
}
