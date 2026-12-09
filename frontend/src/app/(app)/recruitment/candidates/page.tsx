import { getCandidates, getJobPostings } from "@/lib/actions/recruitment";
import { CandidatesClient } from "./_components/candidates-client";

export const metadata = { title: "Candidates" };

export default async function CandidatesPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ jobId?: string }> }>) {
  const { jobId } = await searchParams;
  const [candidates, jobs] = await Promise.all([
    getCandidates(jobId).catch(() => []),
    getJobPostings().catch(() => []),
  ]);
  const activeJob = jobId ? jobs.find((j) => j.id === jobId) ?? null : null;

  return <CandidatesClient candidates={candidates} jobs={jobs} activeJob={activeJob} />;
}
