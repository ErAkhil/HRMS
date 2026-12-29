"use client";

import { useState, useTransition } from "react";
import { runAction } from "@/lib/run-action";
import { reviewDeclaration } from "@/lib/actions/tax-admin";
import { SECTION_LABELS, rupees, type DeclarationReviewItem } from "@/lib/actions/tax-types";

interface Props {
  item: DeclarationReviewItem;
  onClose: () => void;
  onDone: (message: string, decided: boolean) => void;
}

export function ReviewModal({ item, onClose, onDone }: Readonly<Props>) {
  const [amount, setAmount] = useState(String(item.approvedAmount ?? item.amount));
  const [note, setNote] = useState(item.reviewNote ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function decide(status: "APPROVED" | "REJECTED") {
    setError("");
    if (status === "REJECTED" && !note.trim()) {
      setError("Say why it is rejected, so the employee can fix it");
      return;
    }
    const approvedAmount = Number(amount);
    if (status === "APPROVED" && (!Number.isFinite(approvedAmount) || approvedAmount < 0 || approvedAmount > item.amount)) {
      setError(`Approve an amount from 0 up to the ${rupees(item.amount)} declared`);
      return;
    }
    startTransition(async () => {
      const result = await runAction(() => reviewDeclaration(item.id, {
        status,
        ...(status === "APPROVED" ? { approvedAmount } : {}),
        ...(note.trim() ? { reviewNote: note.trim() } : {}),
      }));
      if (!result.ok) { setError(result.message); return; }
      onDone(status === "APPROVED" ? "Declaration approved" : "Declaration rejected", true);
    });
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-panel max-w-md p-6" role="dialog" aria-labelledby="review-title">
        <h3 id="review-title" className="section-title mb-1">Review declaration</h3>
        <p className="text-muted mb-4">{item.employee.name} · {item.employee.employeeCode}</p>
        <dl className="mb-4 grid grid-cols-2 gap-2 text-sm">
          <dt className="text-dark-5 dark:text-dark-6">Section</dt><dd className="text-dark dark:text-white">{SECTION_LABELS[item.section]}</dd>
          <dt className="text-dark-5 dark:text-dark-6">Declared</dt><dd className="font-semibold text-dark dark:text-white">{rupees(item.amount)}</dd>
          {item.description && (<><dt className="text-dark-5 dark:text-dark-6">Details</dt><dd className="text-dark dark:text-white">{item.description}</dd></>)}
          {item.section === "RENT_HRA" && (
            <>
              <dt className="text-dark-5 dark:text-dark-6">Metro city</dt><dd className="text-dark dark:text-white">{item.metroCity ? "Yes" : "No"}</dd>
              <dt className="text-dark-5 dark:text-dark-6">Landlord PAN</dt><dd className="text-dark dark:text-white">{item.landlordPan ?? "Not given"}</dd>
            </>
          )}
          <dt className="text-dark-5 dark:text-dark-6">Proof</dt>
          <dd>
            {item.documentId ? (
              <a href={`/api/documents/${encodeURIComponent(item.documentId)}`} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline">
                {item.documentName ?? "Open proof"}
              </a>
            ) : <span className="text-amber-600 dark:text-amber-400">No proof attached</span>}
          </dd>
        </dl>
        <div className="space-y-3">
          <div>
            <label htmlFor="approved-amount" className="label-field">Approved amount (₹)</label>
            <input id="approved-amount" type="number" min={0} max={item.amount} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field h-9 w-full" />
            <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Approve less than declared when the proof covers less. Legal caps are applied when tax is worked out.</p>
          </div>
          <div>
            <label htmlFor="review-note" className="label-field">Note to the employee</label>
            <textarea id="review-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="input-field w-full resize-none py-2" />
          </div>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button onClick={() => decide("REJECTED")} disabled={isPending}
              className="flex-1 rounded-lg bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-900/20 dark:text-rose-300">
              Reject
            </button>
            <button onClick={() => decide("APPROVED")} disabled={isPending} className="btn-primary flex-1 disabled:opacity-60">
              {isPending ? "Saving…" : "Approve"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
