"use client";

import { useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";

interface Props {
  employeeName: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onReject: (note: string) => void;
}

export function RejectDialog({ employeeName, busy, error, onCancel, onReject }: Readonly<Props>) {
  const [note, setNote] = useState("");
  return (
    <ModalDialog title="Send timesheet back" description={`${employeeName} will see your note and can fix the week.`} size="md" busy={busy} onClose={onCancel}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onReject(note);
        }}
      >
        <div>
          <label className="label-field" htmlFor="reject-note">What needs changing?</label>
          <textarea id="reject-note" required maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="input-field w-full resize-none py-2" />
        </div>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={busy || !note.trim()} className="btn-primary flex-1 disabled:opacity-60">{busy ? "Sending..." : "Send back"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
