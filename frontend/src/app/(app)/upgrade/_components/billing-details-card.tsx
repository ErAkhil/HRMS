"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { saveBillingDetails, type BillingDetails } from "@/lib/actions/billing-invoice";

type Form = { billingName: string; billingAddress: string; gstin: string; billingStateCode: string };

const toForm = (d: BillingDetails): Form => ({
  billingName: d.billingName ?? "",
  billingAddress: d.billingAddress ?? "",
  gstin: d.gstin ?? "",
  billingStateCode: d.billingStateCode ?? "",
});

/** The buyer details printed on each invoice. Changes apply to invoices issued after saving. */
export function BillingDetailsCard({ details }: Readonly<{ details: BillingDetails }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<Form>(() => toForm(details));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // A GSTIN fixes the state: its first two digits are the state code.
  const gstinState = form.gstin.length >= 2 ? details.states.find((s) => s.code === form.gstin.slice(0, 2)) : undefined;
  const stateCode = form.gstin.trim() ? (gstinState?.code ?? "") : form.billingStateCode;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => saveBillingDetails({ ...form, billingStateCode: stateCode }));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setForm(toForm(result.data.details));
      setToast("Billing details saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card card-p space-y-4" aria-label="Billing details">
      <div>
        <h2 className="font-semibold text-dark dark:text-white">Billing details</h2>
        <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">
          Printed as the buyer on your invoices. Add your GSTIN to claim input tax credit. Invoices already issued keep the details they were issued with.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="billing-name" className="label-field">Company legal name</label>
          <input id="billing-name" value={form.billingName} maxLength={200} placeholder={details.orgName}
            onChange={(e) => set("billingName", e.target.value)} className="input-field h-9 w-full" />
        </div>
        <div>
          <label htmlFor="billing-gstin" className="label-field">GSTIN</label>
          <input id="billing-gstin" value={form.gstin} maxLength={15} autoComplete="off"
            pattern="[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]" title="15 characters, like 29AAACM1234A1Z5"
            onChange={(e) => set("gstin", e.target.value.toUpperCase())} className="input-field h-9 w-full uppercase" />
        </div>
        <div>
          <label htmlFor="billing-address" className="label-field">Billing address</label>
          <textarea id="billing-address" value={form.billingAddress} maxLength={500} rows={3} placeholder={details.orgAddress ?? undefined}
            onChange={(e) => set("billingAddress", e.target.value)} className="input-field w-full py-2" />
        </div>
        <div>
          <label htmlFor="billing-state" className="label-field">State</label>
          <select id="billing-state" value={stateCode} disabled={!!form.gstin.trim()}
            onChange={(e) => set("billingStateCode", e.target.value)} className="input-field h-9 w-full disabled:opacity-60">
            <option value="">Not set</option>
            {details.states.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}
          </select>
          {form.gstin.trim() && (
            <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">{gstinState ? "Taken from the GSTIN." : "The GSTIN's first two digits aren't a state code."}</p>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Saving…" : "Save billing details"}</button>
      </div>
      <Toast message={toast} />
    </form>
  );
}
