import type { CandidateFilters } from "@/lib/actions/recruitment";

export function candidateListHref({ page = 1, jobId, stage, search }: CandidateFilters) {
  const params = new URLSearchParams();
  if (jobId) params.set("jobId", jobId);
  if (stage) params.set("stage", stage);
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/recruitment/candidates${query ? `?${query}` : ""}`;
}
