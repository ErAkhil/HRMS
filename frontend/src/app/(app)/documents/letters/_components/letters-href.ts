export type LetterFilters = { page?: number; employeeId?: string; who?: string };

/** `who` only labels the chosen person; the filter itself is the id. */
export function lettersHref({ page = 1, employeeId, who }: LetterFilters) {
  const params = new URLSearchParams();
  if (employeeId) params.set("employee", employeeId);
  if (employeeId && who) params.set("who", who);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/documents/letters${query ? `?${query}` : ""}`;
}
