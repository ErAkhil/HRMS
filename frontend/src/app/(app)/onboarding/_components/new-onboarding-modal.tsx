"use client";

import { ModalDialog } from "@/components/ui/modal-dialog";
import type { ActiveEmployee } from "@/lib/actions/onboarding";

interface Props {
  employees: ActiveEmployee[];
  error: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  isPending: boolean;
}

export function NewOnboardingModal({ employees, error, onClose, onSubmit, isPending }: Readonly<Props>) {
  return (
    <ModalDialog title="Start New Onboarding" busy={isPending} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="onboarding-employee" className="label-field">Employee <span className="text-rose-500">*</span></label>
          <select id="onboarding-employee" name="employeeId" required className="input-field">
            <option value="">Select employee</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.firstName} {e.lastName} — {e.title}
              </option>
            ))}
          </select>
          {employees.length === 0 && <p className="mt-1 text-muted">There is nobody you can start onboarding for right now.</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="onboarding-start" className="label-field">Start Date <span className="text-rose-500">*</span></label>
            <input id="onboarding-start" name="startDate" type="date" required className="input-field" />
          </div>
          <div>
            <label htmlFor="onboarding-due" className="label-field">Due Date</label>
            <input id="onboarding-due" name="dueDate" type="date" className="input-field" />
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Starting…" : "Start Onboarding"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
