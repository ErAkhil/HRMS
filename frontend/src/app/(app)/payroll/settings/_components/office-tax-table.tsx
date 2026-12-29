"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { saveOfficeLocationTax, type OfficeLocationTax } from "@/lib/actions/payroll-settings";

type Draft = { state: string; ptMonthly: string; ptFebruary: string };

const draftOf = (o: OfficeLocationTax): Draft => ({
  state: o.state ?? "",
  ptMonthly: String(o.ptMonthly),
  ptFebruary: o.ptFebruary == null ? "" : String(o.ptFebruary),
});

function OfficeRow({ office, onMessage }: Readonly<{ office: OfficeLocationTax; onMessage: (m: string) => void }>) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftOf(office));
  const [saving, setSaving] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(office));
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  async function save() {
    setSaving(true);
    const result = await runAction(() => saveOfficeLocationTax(office.id, {
      state: draft.state.trim() || null,
      ptMonthly: Number(draft.ptMonthly || 0),
      ptFebruary: draft.ptFebruary.trim() === "" ? null : Number(draft.ptFebruary),
    }));
    setSaving(false);
    onMessage(result.ok ? `Saved professional tax for ${office.name}` : result.message);
    if (result.ok) router.refresh();
  }

  return (
    <tr className="tr-body">
      <td className="td">
        <p className="font-medium text-dark dark:text-white">{office.name}</p>
        <p className="text-xs text-dark-5 dark:text-dark-6">{office.address}{office.isActive ? "" : " · inactive"}</p>
      </td>
      <td className="td">
        <input aria-label={`State of ${office.name}`} value={draft.state} maxLength={60} placeholder="e.g. Chandigarh"
          onChange={(e) => set("state", e.target.value)} className="input-field h-9 w-40" />
      </td>
      <td className="td">
        <input aria-label={`Monthly professional tax for ${office.name}`} type="number" min={0} step={1} value={draft.ptMonthly}
          onChange={(e) => set("ptMonthly", e.target.value)} className="input-field h-9 w-28" />
      </td>
      <td className="td">
        <input aria-label={`February professional tax for ${office.name}`} type="number" min={0} step={1} value={draft.ptFebruary}
          placeholder="Same" onChange={(e) => set("ptFebruary", e.target.value)} className="input-field h-9 w-28" />
      </td>
      <td className="td text-right">
        <button onClick={save} disabled={!changed || saving} className="btn-primary btn-sm disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
      </td>
    </tr>
  );
}

/** Professional tax is set per office: people in that office pay its monthly amount (and the February one, if set). */
export function OfficeTaxTable({ offices }: Readonly<{ offices: OfficeLocationTax[] | null }>) {
  const { toast, setToast } = useToast();
  return (
    <div className="card overflow-hidden">
      <div className="divider p-5">
        <h2 className="section-title">Professional tax by office</h2>
        <p className="text-muted">
          0 means no professional tax (Chandigarh and Delhi charge none). Leave February empty when the state charges the
          same every month. People without an office pay none; set each person&apos;s office on their profile.
        </p>
      </div>
      {offices === null && <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load the offices. Please try again.</p>}
      {offices?.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">
          Your company has no office locations yet, so nobody pays professional tax.
        </p>
      )}
      {offices && offices.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="thead-row">
                <th className="th">Office</th>
                <th className="th">State</th>
                <th className="th">Monthly (₹)</th>
                <th className="th">February (₹)</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {offices.map((o) => <OfficeRow key={`${o.id}-${o.ptMonthly}-${o.ptFebruary}-${o.state}`} office={o} onMessage={setToast} />)}
            </tbody>
          </table>
        </div>
      )}
      <Toast message={toast} />
    </div>
  );
}
