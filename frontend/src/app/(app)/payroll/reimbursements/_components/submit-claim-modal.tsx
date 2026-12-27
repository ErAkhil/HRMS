"use client";

import { useState } from "react";
import { submitClaim, updateClaim } from "@/lib/actions/reimbursements";
import { CLAIM_CATEGORIES, asCategory } from "./claim-options";
import type { ClaimRow } from "./claims-table";

const EMPTY_FORM = { category: "TRAVEL", amount: "", date: "", description: "" };

interface Props {
  /** Given when the owner fixes a pending claim. */
  claim?: ClaimRow;
  /** YYYY-MM-DD in the company's time zone, the day the server checks claims against. */
  today: string;
  onClose: () => void;
  onSubmitted: () => void;
  onMessage: (message: string) => void;
}

type ClaimForm = typeof EMPTY_FORM;

/** The same day a year earlier (29 Feb rolls to 1 Mar). */
function yearBefore(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

function ClaimFields({ form, update, today }: Readonly<{ form: ClaimForm; update: (k: keyof ClaimForm, v: string) => void; today: string }>) {
  return (
    <>
      <div>
        <label className="label-field" htmlFor="claim-category">Category</label>
        <select id="claim-category" value={form.category} onChange={(e) => update("category", e.target.value)} className="input-field h-9 w-full">
          {CLAIM_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label-field" htmlFor="claim-amount">Amount (₹)</label>
        <input id="claim-amount" type="number" placeholder="Enter amount" value={form.amount} onChange={(e) => update("amount", e.target.value)} className="input-field h-9 w-full" />
      </div>
      <div>
        <label className="label-field" htmlFor="claim-date">Date</label>
        <input id="claim-date" type="date" min={yearBefore(today)} max={today} value={form.date} onChange={(e) => update("date", e.target.value)} className="input-field h-9 w-full" />
      </div>
      <div>
        <label className="label-field" htmlFor="claim-description">Description</label>
        <textarea id="claim-description" rows={3} maxLength={1000} placeholder="Describe the expense..." value={form.description} onChange={(e) => update("description", e.target.value)} className="input-field w-full resize-none py-2" />
      </div>
    </>
  );
}

export function SubmitClaimModal({ claim, today, onClose, onSubmitted, onMessage }: Readonly<Props>) {
  const [form, setForm] = useState<ClaimForm>(
    claim ? { category: claim.category, amount: String(claim.amount), date: claim.date.slice(0, 10), description: claim.description } : EMPTY_FORM,
  );
  const [submitting, setSubmitting] = useState(false);

  const update = (k: keyof ClaimForm, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function handleSubmit() {
    const category = asCategory(form.category);
    if (!category || !form.amount || !form.date || !form.description) {
      onMessage("Please fill all required fields");
      return;
    }
    setSubmitting(true);
    try {
      const data = { category, amount: Number(form.amount), date: form.date, description: form.description };
      const result = await (claim ? updateClaim(claim.id, data) : submitClaim(data));
      if (!result.ok) { onMessage(result.error); return; }
      setForm(EMPTY_FORM);
      onMessage(claim ? "Claim updated" : "Claim submitted successfully!");
      onSubmitted();
    } catch {
      onMessage("Failed to submit claim. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-panel max-w-md p-6">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="section-title">{claim ? "Edit Claim" : "Submit Reimbursement Claim"}</h3>
          <button onClick={onClose} aria-label="Close" className="text-dark-5 hover:text-dark dark:text-dark-6">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="space-y-4">
          <ClaimFields form={form} update={update} today={today} />
          <div className="flex gap-3 pt-2">
            <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button onClick={handleSubmit} disabled={submitting} className="btn-primary flex-1 disabled:opacity-60">
              {submitting ? "Saving..." : claim ? "Save Changes" : "Submit Claim"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
