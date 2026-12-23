"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleExitTask, type OffboardingRecord } from "@/lib/actions/onboarding";

interface Props {
  record: OffboardingRecord;
  onClose: () => void;
  onError: (message: string) => void;
}

export function ExitDetailsModal({ record, onClose, onError }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tasks, applyTick] = useOptimistic(record.tasks, (current, tick: { id: number; done: boolean }) =>
    current.map((t) => (t.id === tick.id ? { ...t, done: tick.done } : t)),
  );

  const details = [
    { label: "Employee", value: record.name },
    { label: "Role", value: record.role },
    { label: "Department", value: record.department },
    { label: "Last Day", value: record.lastDay },
    ...(record.reason === null ? [] : [{ label: "Exit Reason", value: record.reason }]),
  ];

  function handleToggle(id: number, done: boolean) {
    startTransition(async () => {
      applyTick({ id, done });
      const result = await toggleExitTask(record.id, id, done);
      if (!result.ok) onError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="modal-overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="exit-details-title" className="modal-panel max-w-md p-6">
        <h2 id="exit-details-title" className="mb-4 text-lg font-bold text-dark dark:text-white">Exit Details</h2>
        <dl className="space-y-3 text-sm">
          {details.map((d) => (
            <div key={d.label} className="flex justify-between gap-4">
              <dt className="text-muted">{d.label}</dt>
              <dd className="text-right font-medium text-dark dark:text-white">{d.value}</dd>
            </div>
          ))}
        </dl>
        {tasks.length > 0 && <fieldset disabled={!record.canEdit || isPending} className="mt-4 border-t border-gray-3 pt-4 dark:border-dark-3">
          <legend className="sr-only">Exit checklist</legend>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Exit Checklist</p>
          <div className="space-y-2">
            {tasks.map((t) => (
              <label key={t.id} className={`flex items-center gap-2 text-sm ${record.canEdit ? "cursor-pointer" : ""}`}>
                <input type="checkbox" checked={t.done} onChange={(e) => handleToggle(t.id, e.target.checked)} className="size-4 rounded accent-primary-600" />
                <span className={t.done ? "text-dark-5 line-through dark:text-dark-6" : "text-dark dark:text-white"}>{t.title}</span>
                <span className={`ml-auto ${t.done ? "badge-success" : "badge-warning"}`}>{t.done ? "Done" : "Pending"}</span>
              </label>
            ))}
          </div>
          {!record.canEdit && <p className="mt-3 text-muted">Only HR or this person&apos;s manager can update the checklist.</p>}
        </fieldset>}
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="btn-secondary">Close</button>
        </div>
      </div>
    </div>
  );
}
