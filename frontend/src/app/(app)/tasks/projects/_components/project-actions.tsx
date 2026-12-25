"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteProject, updateProject, type SerializedProject } from "@/lib/actions/tasks";
import { runAction } from "@/lib/run-action";

const STATUSES = [
  { value: "ACTIVE", label: "Active" },
  { value: "ON_HOLD", label: "On hold" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

type Status = (typeof STATUSES)[number]["value"];
const asStatus = (value: string): Status | null => STATUSES.find((s) => s.value === value)?.value ?? null;

/** Close or reopen a project, or delete an empty one; a project with tasks or hours is closed instead. */
export function ProjectActions({ project, onMessage }: Readonly<{ project: SerializedProject; onMessage: (message: string) => void }>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function changeStatus(value: string) {
    const status = asStatus(value);
    if (!status || status === project.status) return;
    startTransition(async () => {
      const result = await runAction(() => updateProject(project.id, { status }));
      onMessage(result.ok ? "Project updated" : result.message);
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm(`Delete the project "${project.name}"? This can't be undone.`)) return;
    startTransition(async () => {
      const result = await runAction(() => deleteProject(project.id));
      onMessage(result.ok ? "Project deleted" : result.message);
      router.refresh();
    });
  }

  return (
    <div className="mt-4 flex items-center justify-between gap-2 border-t border-gray-2 pt-3 dark:border-dark-3">
      <label className="flex items-center gap-2 text-xs text-dark-5 dark:text-dark-6">
        Status
        <select aria-label={`Status of ${project.name}`} value={project.status} disabled={pending} onChange={(e) => changeStatus(e.target.value)} className="input-field h-8 py-0 text-xs">
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      {project.totalTasks === 0 && (
        <button onClick={remove} disabled={pending} className="text-xs font-medium text-rose-dark hover:underline disabled:opacity-60">
          Delete
        </button>
      )}
    </div>
  );
}
