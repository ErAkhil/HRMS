"use client";

import { useEffect, useState } from "react";
import type { OnboardingRecord } from "@/lib/actions/onboarding";
import { toggleOnboardingTask } from "@/lib/actions/onboarding";

interface Props {
  record: OnboardingRecord;
  onClose: () => void;
  onTaskUpdated: (recordId: string, tasks: OnboardingRecord["tasks"], progress: number, pending: number, status: string) => void;
  onError: (msg: string) => void;
}

export function OnboardingChecklistModal({ record, onClose, onTaskUpdated, onError }: Readonly<Props>) {
  const [tasks, setTasks] = useState(record.tasks);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);

  useEffect(() => {
    setTasks(record.tasks);
  }, [record.id, record.tasks]);

  const completedCount = tasks.filter((t) => t.done).length;
  const progress = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  async function handleToggle(taskId: number, nextDone: boolean) {
    const previous = tasks;
    const optimistic = tasks.map((t) => (t.id === taskId ? { ...t, done: nextDone } : t));
    setTasks(optimistic);
    setBusyTaskId(taskId);
    try {
      const res = await toggleOnboardingTask(record.id, taskId, nextDone);
      if (!res.ok) {
        setTasks(previous);
        onError(res.error);
        return;
      }
      const saved = res.record;
      setTasks(saved.tasks);
      onTaskUpdated(record.id, saved.tasks, saved.progress, saved.pending, saved.status);
    } catch {
      setTasks(previous);
      onError("Failed to update checklist task");
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-modal dark:bg-dark-2">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-dark dark:text-white">{record.name}</h2>
            <p className="text-xs text-dark-5 dark:text-dark-6">
              {record.role} · {record.department} · {progress}% complete
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checklist"
            className="flex size-8 items-center justify-center rounded-lg text-dark-5 hover:bg-gray-2 dark:text-dark-6 dark:hover:bg-dark-3"
          >
            <svg className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-2.5">
          {tasks.length === 0 ? (
            <p className="py-6 text-center text-sm text-dark-5 dark:text-dark-6">No checklist tasks configured.</p>
          ) : (
            tasks.map((task) => (
              <label
                key={task.id}
                className={`flex items-center justify-between gap-3 rounded-xl border border-gray-3 px-4 py-3 dark:border-dark-3 ${record.canEdit ? "cursor-pointer hover:bg-gray-1 dark:hover:bg-dark-3/40" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={task.done}
                    disabled={!record.canEdit || busyTaskId === task.id}
                    onChange={(e) => void handleToggle(task.id, e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span
                    className={`text-sm font-medium ${
                      task.done ? "line-through text-dark-5 dark:text-dark-6" : "text-dark dark:text-white"
                    }`}
                  >
                    {task.title}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    task.done
                      ? "bg-emerald-light text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald"
                      : "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber"
                  }`}
                >
                  {task.done ? "Done" : "Pending"}
                </span>
              </label>
            ))
          )}
        </div>

        {!record.canEdit && <p className="mt-3 text-muted">Only HR or this person&apos;s manager can update the checklist.</p>}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busyTaskId !== null}
            className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
          >
            {record.canEdit ? "Done" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
