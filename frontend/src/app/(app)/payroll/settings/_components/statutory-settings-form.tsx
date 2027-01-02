"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { savePayrollSettings, type PayrollSettings } from "@/lib/actions/payroll-settings";
import { TaxNumbersSection } from "./tax-numbers-section";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Form = {
  pfFullBasic: boolean;
  pfWageCeiling: string;
  esiEnabled: boolean;
  esiWageCeiling: string;
  customStructure: boolean;
  basicPercent: string;
  hraPercent: string;
  cutoffMonth: string;
  cutoffDay: string;
  tan: string;
  pan: string;
};

function toForm(s: PayrollSettings): Form {
  const [month, day] = s.regimeCutoff.split("-");
  return {
    pfFullBasic: s.pfFullBasic,
    pfWageCeiling: String(s.pfWageCeiling),
    esiEnabled: s.esiEnabled,
    esiWageCeiling: String(s.esiWageCeiling),
    customStructure: s.basicPercent !== null,
    basicPercent: String(s.basicPercent ?? 50),
    hraPercent: String(s.hraPercent),
    cutoffMonth: month ?? "04",
    cutoffDay: String(Number(day ?? 30)),
    tan: s.tan ?? "",
    pan: s.pan ?? "",
  };
}

function Section({ title, hint, children }: Readonly<{ title: string; hint: string; children: React.ReactNode }>) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-gray-3 p-4 dark:border-dark-3">
      <legend className="px-1 text-sm font-semibold text-dark dark:text-white">{title}</legend>
      <p className="text-xs text-dark-5 dark:text-dark-6">{hint}</p>
      {children}
    </fieldset>
  );
}

export function StatutorySettingsForm({ settings }: Readonly<{ settings: PayrollSettings }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<Form>(() => toForm(settings));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data: PayrollSettings = {
      pfFullBasic: form.pfFullBasic,
      pfWageCeiling: Number(form.pfWageCeiling),
      esiEnabled: form.esiEnabled,
      esiWageCeiling: Number(form.esiWageCeiling),
      basicPercent: form.customStructure ? Number(form.basicPercent) : null,
      hraPercent: Number(form.hraPercent),
      regimeCutoff: `${form.cutoffMonth}-${form.cutoffDay.padStart(2, "0")}`,
      tan: form.tan.trim().toUpperCase() || null,
      pan: form.pan.trim().toUpperCase() || null,
    };
    startTransition(async () => {
      const result = await runAction(() => savePayrollSettings(data));
      setToast(result.ok ? "Payroll settings saved" : result.message);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card card-p space-y-4">
      <h2 className="section-title">Statutory settings</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Provident Fund" hint="Employee 12% and employer 12% (EPS 8.33% of up to ₹15,000, the rest EPF).">
          <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
            <input type="radio" name="pf" checked={!form.pfFullBasic} onChange={() => set("pfFullBasic", false)} />
            On wages up to the ceiling
          </label>
          <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
            <input type="radio" name="pf" checked={form.pfFullBasic} onChange={() => set("pfFullBasic", true)} />
            On the full basic
          </label>
          <div>
            <label htmlFor="pf-ceiling" className="label-field">PF wage ceiling (₹ a month)</label>
            <input id="pf-ceiling" type="number" min={1} step={1} required value={form.pfWageCeiling} disabled={form.pfFullBasic}
              onChange={(e) => set("pfWageCeiling", e.target.value)} className="input-field h-9 w-full disabled:opacity-60" />
          </div>
        </Section>

        <Section title="ESI" hint="Employee 0.75% and employer 3.25% of gross, for people whose wages are at or below the ceiling.">
          <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
            <input type="checkbox" checked={form.esiEnabled} onChange={(e) => set("esiEnabled", e.target.checked)} />
            Deduct ESI
          </label>
          <div>
            <label htmlFor="esi-ceiling" className="label-field">ESI wage ceiling (₹ a month)</label>
            <input id="esi-ceiling" type="number" min={1} step={1} required value={form.esiWageCeiling} disabled={!form.esiEnabled}
              onChange={(e) => set("esiWageCeiling", e.target.value)} className="input-field h-9 w-full disabled:opacity-60" />
          </div>
        </Section>

        <Section title="Salary structure" hint="How monthly gross splits into basic, HRA and allowances. The labour codes need basic at least 50% of pay.">
          <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
            <input type="checkbox" checked={form.customStructure} onChange={(e) => set("customStructure", e.target.checked)} />
            Set basic as a percent of gross (otherwise basic is gross ÷ 1.5)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="basic-pct" className="label-field">Basic (% of gross)</label>
              <input id="basic-pct" type="number" min={50} max={90} step={1} required value={form.basicPercent} disabled={!form.customStructure}
                onChange={(e) => set("basicPercent", e.target.value)} className="input-field h-9 w-full disabled:opacity-60" />
            </div>
            <div>
              <label htmlFor="hra-pct" className="label-field">HRA (% of basic)</label>
              <input id="hra-pct" type="number" min={0} max={100} step={1} required value={form.hraPercent}
                onChange={(e) => set("hraPercent", e.target.value)} className="input-field h-9 w-full" />
            </div>
          </div>
        </Section>

        <Section title="Tax regime cut-off" hint="Employees may change their regime once a financial year, until this day. HR can change it any time.">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cutoff-month" className="label-field">Month</label>
              <select id="cutoff-month" value={form.cutoffMonth} onChange={(e) => set("cutoffMonth", e.target.value)} className="input-field h-9 w-full">
                {MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="cutoff-day" className="label-field">Day</label>
              <input id="cutoff-day" type="number" min={1} max={31} step={1} required value={form.cutoffDay}
                onChange={(e) => set("cutoffDay", e.target.value)} className="input-field h-9 w-full" />
            </div>
          </div>
        </Section>

        <TaxNumbersSection tan={form.tan} pan={form.pan} onChange={set} />
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Saving…" : "Save settings"}</button>
      </div>
      <Toast message={toast} />
    </form>
  );
}
