import { requireRole } from "@/lib/session";
import { getDepartments } from "@/lib/actions/departments";
import { getJobPostings } from "@/lib/actions/recruitment";
import { JobsClient } from "./_components/jobs-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Job Postings" };

const DAY_MS = 86_400_000;

function daysOpen(postedAt: string, closedAt: string | null) {
  const end = closedAt ? new Date(closedAt).getTime() : Date.now();
  return Math.max(0, Math.floor((end - new Date(postedAt).getTime()) / DAY_MS));
}

export default async function JobsPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [jobs, departments] = await Promise.all([
    getJobPostings().catch(orElse([])),
    getDepartments().catch(orElse([])),
  ]);

  return (
    <JobsClient
      jobs={jobs.map((job) => ({ ...job, daysOpen: daysOpen(job.postedAt, job.closedAt) }))}
      departments={departments.map((d) => d.name)}
    />
  );
}
