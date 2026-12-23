import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { getCandidates, getJobPostings } from "@/lib/actions/recruitment";
import { lastPageOf, pageParam } from "@/lib/paging";
import { CandidatesClient } from "./_components/candidates-client";
import { candidateListHref } from "./_components/candidate-list-href";
import { CANDIDATE_STAGES, NO_CANDIDATES } from "./_components/stages";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Candidates" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function CandidatesPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const sp = await searchParams;
  const filters = {
    page: pageParam(sp.page),
    jobId: one(sp.jobId) || undefined,
    stage: CANDIDATE_STAGES.find((s) => s === sp.stage),
    search: one(sp.search).slice(0, 100) || undefined,
  };
  const [data, jobs] = await Promise.all([
    getCandidates(filters).catch(orElse({ items: [], total: 0, page: 1, pageSize: 25, stageCounts: NO_CANDIDATES })),
    getJobPostings().catch(orElse([])),
  ]);
  const lastPage = lastPageOf(data);
  if (filters.page > lastPage) redirect(candidateListHref({ ...filters, page: lastPage }));

  const activeJob = filters.jobId ? jobs.find((j) => j.id === filters.jobId) ?? null : null;
  return <CandidatesClient data={data} filters={filters} jobs={jobs} activeJob={activeJob} />;
}
