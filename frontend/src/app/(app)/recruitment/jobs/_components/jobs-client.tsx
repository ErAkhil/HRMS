"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { saveJob, setJobOpen, type JobInput } from "@/lib/actions/recruitment";
import { JobCard, type JobRow } from "./job-card";
import { JobFormModal } from "./job-form-modal";
import { runAction } from "@/lib/run-action";

interface Props {
  jobs: JobRow[];
  departments: string[];
}

export function JobsClient({ jobs, departments }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [editing, setEditing] = useState<JobRow | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const activeCount = jobs.filter((j) => j.isActive).length;
  const totalApplications = jobs.reduce((sum, j) => sum + j.candidateCount, 0);

  function openForm(target: JobRow | "new") {
    setError(null);
    setEditing(target);
  }

  function handleSave(data: JobInput) {
    const id = editing && editing !== "new" ? editing.id : undefined;
    startTransition(async () => {
      const result = await runAction(() => saveJob(data, id));
      if (!result.ok) { setError(result.message); return; }
      setEditing(null);
      setToast(id ? "Job updated" : "Job posted");
      router.refresh();
    });
  }

  function handleSetOpen(job: JobRow, isActive: boolean) {
    startTransition(async () => {
      const result = await runAction(() => setJobOpen(job.id, isActive));
      setToast(result.ok ? `${job.title} ${isActive ? "reopened" : "closed"}` : result.message);
      router.refresh();
    });
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/recruitment" className="hover:text-primary-600">Recruitment</Link>
            <span>/</span>
            <span>Job Postings</span>
          </div>
          <h1 className="page-title">Job Postings</h1>
          <p className="text-muted">
            {activeCount} active opening{activeCount === 1 ? "" : "s"} · {totalApplications} total application{totalApplications === 1 ? "" : "s"}
          </p>
        </div>
        <button type="button" onClick={() => openForm("new")} className="btn-primary">+ Post a Job</button>
      </div>

      {jobs.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-sm font-medium text-dark dark:text-white">No job postings yet</p>
          <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Post a job to start adding candidates.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              isPending={isPending}
              onEdit={() => openForm(job)}
              onSetOpen={(isActive) => handleSetOpen(job, isActive)}
            />
          ))}
        </div>
      )}

      {editing && (
        <JobFormModal
          job={editing === "new" ? null : editing}
          departments={departments}
          error={error}
          isPending={isPending}
          onClose={() => setEditing(null)}
          onSave={handleSave}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
