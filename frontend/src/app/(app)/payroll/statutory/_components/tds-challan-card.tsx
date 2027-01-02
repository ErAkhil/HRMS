"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { rupees } from "@/lib/actions/tax-types";
import { deleteTdsChallan, saveTdsChallan, type TdsChallan } from "@/lib/actions/payroll-filings";

type Form = { bsrCode: string; depositDate: string; challanSerial: string; tax: string; interest: string; fee: string };

const toForm = (c: TdsChallan | null, tds: number): Form => ({
  bsrCode: c?.bsrCode ?? "",
  depositDate: c?.depositDate ?? "",
  challanSerial: c?.challanSerial ?? "",
  tax: String(c?.tax ?? tds),
  interest: String(c?.interest ?? 0),
  fee: String(c?.fee ?? 0),
});

interface Props {
  runId: string;
  label: string;
  /** First day of the run's month and today, as YYYY-MM-DD: the deposit date must fall between them. */
  minDate: string;
  maxDate: string;
  tds: number;
  challan: TdsChallan | null;
}

const FIELDS: { key: keyof Form; label: string; type: string; extra: Record<string, string | number> }[] = [
  { key: "bsrCode", label: "BSR code", type: "text", extra: { pattern: "[0-9]{7}", maxLength: 7, inputMode: "numeric", title: "7 digits" } },
  { key: "challanSerial", label: "Challan serial no.", type: "text", extra: { pattern: "[0-9]{5}", maxLength: 5, inputMode: "numeric", title: "5 digits" } },
  { key: "tax", label: "Income tax (₹)", type: "number", extra: { min: 0, step: "0.01" } },
  { key: "interest", label: "Interest (₹)", type: "number", extra: { min: 0, step: "0.01" } },
  { key: "fee", label: "Late fee (₹)", type: "number", extra: { min: 0, step: "0.01" } },
];

/** The challan that paid this month's TDS; the TDS return needs one for every month with tax deducted. */
export function TdsChallanCard({ runId, label, minDate, maxDate, tds, challan }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<Form>(() => toForm(challan, tds));
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  function finish(ok: boolean, message: string, done: string) {
    if (!ok) {
      setError(message);
      return;
    }
    setToast(done);
    router.refresh();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const data = {
      bsrCode: form.bsrCode.trim(),
      depositDate: form.depositDate,
      challanSerial: form.challanSerial.trim(),
      tax: Number(form.tax),
      interest: Number(form.interest || 0),
      fee: Number(form.fee || 0),
    };
    startTransition(async () => {
      const result = await runAction(() => saveTdsChallan(runId, data));
      finish(result.ok, result.ok ? "" : result.message, "Challan saved");
    });
  }

  function handleRemove() {
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => deleteTdsChallan(runId));
      if (result.ok) setForm(toForm(null, tds));
      finish(result.ok, result.ok ? "" : result.message, "Challan removed");
    });
  }

  const short = challan && challan.tax < tds;
  return (
    <form onSubmit={handleSubmit} className="card card-p space-y-4" aria-label="TDS challan">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="section-title">TDS challan · {label}</h2>
          <p className="text-muted">From the challan (ITNS 281) that paid this month&apos;s TDS of {rupees(tds)}. Due by the 7th of the next month.</p>
        </div>
        {challan ? (
          <span className={`badge ${short ? "badge-warning" : "badge-success"}`}>{short ? "Less than the TDS" : "Entered"}</span>
        ) : (
          <span className="badge badge-warning">Not entered</span>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="challan-date" className="label-field">Date of deposit</label>
          <input id="challan-date" type="date" required min={minDate} max={maxDate} value={form.depositDate}
            onChange={(e) => set("depositDate", e.target.value)} className="input-field h-9 w-full" />
        </div>
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`challan-${f.key}`} className="label-field">{f.label}</label>
            <input id={`challan-${f.key}`} type={f.type} required={f.key !== "interest" && f.key !== "fee"} value={form[f.key]}
              onChange={(e) => set(f.key, e.target.value)} className="input-field h-9 w-full" {...f.extra} />
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex justify-end gap-2">
        {challan && (
          <button type="button" onClick={handleRemove} disabled={isPending} className="btn-secondary disabled:opacity-60">Remove</button>
        )}
        <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Saving…" : "Save challan"}</button>
      </div>
      <Toast message={toast} />
    </form>
  );
}
