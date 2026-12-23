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

const EXIT_REASONS = ["Resignation", "Termination", "Retirement", "Contract End", "Relocation"];

export function NewOffboardingModal({ employees, error, onClose, onSubmit, isPending }: Readonly<Props>) {
  return (
    <ModalDialog title="Initiate Offboarding" busy={isPending} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="exit-employee" className="label-field">Employee <span className="text-rose-500">*</span></label>
          <select id="exit-employee" name="employeeId" required className="input-field">
            <option value="">Select employee</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.firstName} {e.lastName} — {e.title}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="exit-last-day" className="label-field">Last Working Day <span className="text-rose-500">*</span></label>
            <input id="exit-last-day" name="lastWorkingDay" type="date" required className="input-field" />
          </div>
          <div>
            <label htmlFor="exit-reason" className="label-field">Reason</label>
            <select id="exit-reason" name="reason" className="input-field">
              <option value="">Select reason</option>
              {EXIT_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Initiating…" : "Initiate"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
