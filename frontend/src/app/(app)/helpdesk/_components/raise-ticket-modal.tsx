"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { raiseTicket } from "@/lib/actions/helpdesk";
import { CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL, asCategory, asPriority } from "./ticket-options";

export function RaiseTicketModal({ onClose, onMessage }: Readonly<{ onClose: () => void; onMessage: (m: string) => void }>) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const category = asCategory(data.get("category"));
    const priority = asPriority(data.get("priority"));
    if (!category || !priority) { onMessage("Choose a category and priority"); return; }
    setSaving(true);
    try {
      const result = await raiseTicket({
        category,
        priority,
        subject: String(data.get("subject") ?? ""),
        description: String(data.get("description") ?? ""),
      });
      if (!result.ok) { onMessage(result.error); return; }
      onMessage("Ticket raised. HR will reply here.");
      router.push(result.id ? `/helpdesk/${result.id}` : "/helpdesk?view=mine");
    } catch {
      onMessage("Failed to raise the ticket. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div role="dialog" aria-modal="true" aria-label="Raise a ticket" className="modal-panel max-w-lg p-6">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="section-title">Raise a ticket</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-dark-5 hover:text-dark dark:text-dark-6">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-field" htmlFor="ticket-category">Category</label>
              <select id="ticket-category" name="category" required defaultValue="OTHER" className="input-field h-9 w-full">
                {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
            </div>
            <div>
              <label className="label-field" htmlFor="ticket-priority">Priority</label>
              <select id="ticket-priority" name="priority" required defaultValue="MEDIUM" className="input-field h-9 w-full">
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label-field" htmlFor="ticket-subject">Subject</label>
            <input id="ticket-subject" name="subject" required minLength={3} maxLength={150} placeholder="e.g. Payslip for November shows wrong PF" className="input-field h-9 w-full" />
          </div>
          <div>
            <label className="label-field" htmlFor="ticket-description">Details</label>
            <textarea id="ticket-description" name="description" required minLength={5} maxLength={5000} rows={5} className="input-field w-full resize-y py-2" />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? "Sending…" : "Raise ticket"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
