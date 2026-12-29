"use client";

import { useState, useTransition } from "react";
import { runAction } from "@/lib/run-action";
import { savePriorIncome } from "@/lib/actions/tax-admin";
import { fyLabel, type TaxPerson } from "@/lib/actions/tax-types";

interface Props {
  person: TaxPerson;
  fy: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const FIELDS = [
  { key: "gross", label: "Gross pay (₹)" },
  { key: "tds", label: "Tax deducted (TDS, ₹)" },
  { key: "pf", label: "Employee PF (₹)" },
  { key: "professionalTax", label: "Professional tax (₹)" },
] as const;

type Amounts = Record<(typeof FIELDS)[number]["key"], string>;

/** Pay and tax for months of the year paid elsewhere (a previous employer or system), counted in the year's tax. */
export function PriorIncomeModal({ person, fy, onClose, onSaved }: Readonly<Props>) {
  const prior = person.priorIncome;
  const [amounts, setAmounts] = useState<Amounts>({
    gross: String(prior?.gross ?? 0),
    tds: String(prior?.tds ?? 0),
    pf: String(prior?.pf ?? 0),
    professionalTax: String(prior?.professionalTax ?? 0),
  });
  const [note, setNote] = useState(prior?.note ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await runAction(() => savePriorIncome(person.id, {
        fy,
        gross: Number(amounts.gross || 0),
        tds: Number(amounts.tds || 0),
        pf: Number(amounts.pf || 0),
        professionalTax: Number(amounts.professionalTax || 0),
        ...(note.trim() ? { note: note.trim() } : {}),
      }));
      if (!result.ok) { setError(result.message); return; }
      onSaved(`Saved earlier income for ${person.name}`);
    });
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={handleSubmit} className="modal-panel max-w-md space-y-4 p-6" role="dialog" aria-labelledby="prior-title">
        <div>
          <h3 id="prior-title" className="section-title">Earlier income · {fyLabel(fy)}</h3>
          <p className="text-muted">{person.name}: totals for the months of this year paid outside Monja.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((f) => (
            <div key={f.key}>
              <label htmlFor={`prior-${f.key}`} className="label-field">{f.label}</label>
              <input id={`prior-${f.key}`} type="number" min={0} step="0.01" required value={amounts[f.key]}
                onChange={(e) => setAmounts((a) => ({ ...a, [f.key]: e.target.value }))} className="input-field h-9 w-full" />
            </div>
          ))}
        </div>
        <div>
          <label htmlFor="prior-note" className="label-field">Note (optional)</label>
          <input id="prior-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Apr–Jun at previous employer" className="input-field h-9 w-full" />
        </div>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary flex-1 disabled:opacity-60">{isPending ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}
