"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deactivateEmployee, type EmployeeProfile } from "@/lib/actions/employees";
import { PersonPicker, type PickedPerson } from "../../_components/person-picker";
import { runAction } from "@/lib/run-action";

interface Props {
  employee: EmployeeProfile;
  onClose: () => void;
}

/** Confirms a deactivation and, when the person still manages people, decides who those people report to next. */
export function DeactivateModal({ employee, onClose }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const [manager, setManager] = useState<PickedPerson | null>(
    employee.manager ? { id: employee.manager.id, name: `${employee.manager.firstName} ${employee.manager.lastName}` } : null,
  );
  const name = `${employee.firstName} ${employee.lastName}`;
  const reports = employee.activeReports;

  function confirm() {
    setError("");
    if (reports > 0 && !unassigned && !manager) {
      setError("Pick a new manager, or choose to leave them without one.");
      return;
    }
    startTransition(async () => {
      const reassignTo = reports === 0 ? undefined : unassigned ? null : manager?.id;
      const result = await runAction(() => deactivateEmployee(employee.id, reassignTo));
      if (!result.ok) { setError(result.message); return; }
      router.push("/employees");
      router.refresh();
    });
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="deactivate-title">
      <div className="modal-panel w-full max-w-lg">
        <div className="modal-header">
          <h2 id="deactivate-title" className="text-lg font-bold text-dark dark:text-white">Deactivate {name}?</h2>
        </div>
        <div className="space-y-4 p-6">
          <p className="text-sm text-dark-5 dark:text-dark-6">They will lose access immediately.</p>
          {reports > 0 && (
            <fieldset className="space-y-3 rounded-lg border border-gray-3 p-4 dark:border-dark-3">
              <legend className="px-1 text-sm font-medium text-dark dark:text-white">
                {reports} {reports === 1 ? "person reports" : "people report"} to {employee.firstName}
              </legend>
              <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
                <input type="radio" name="reports" checked={!unassigned} onChange={() => setUnassigned(false)} />
                Move them to a new manager
              </label>
              {!unassigned && (
                <PersonPicker
                  inputId="reassign-manager" label="New manager" selected={manager} onSelect={setManager}
                  emptyText="Nobody chosen" removeText="Clear" excludeId={employee.id} needsApprover
                />
              )}
              <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
                <input type="radio" name="reports" checked={unassigned} onChange={() => setUnassigned(true)} />
                Leave them without a manager
              </label>
            </fieldset>
          )}
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="btn-secondary" disabled={isPending}>Cancel</button>
            <button type="button" onClick={confirm} disabled={isPending} className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              {isPending ? "Deactivating…" : "Deactivate"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
