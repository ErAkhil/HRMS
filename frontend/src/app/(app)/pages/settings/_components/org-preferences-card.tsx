"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateOrgSettings, type OrgSettings } from "@/lib/actions/org-settings";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FIELD =
  "h-11 w-full rounded-lg border border-stroke bg-transparent px-4 text-sm text-dark outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 dark:border-dark-3 dark:bg-dark-2 dark:text-white";

type Props = { settings: OrgSettings; timeZones: string[] };

export function OrgPreferencesCard({ settings, timeZones }: Readonly<Props>) {
  const router = useRouter();
  const [timezone, setTimezone] = useState(settings.timezone);
  const [workDays, setWorkDays] = useState<number[]>(settings.workDays);
  const [hrEmail, setHrEmail] = useState(settings.hrEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, setToast } = useToast();

  function toggleDay(day: number) {
    setWorkDays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b)));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const result = await runAction(() => updateOrgSettings({ timezone, workDays, hrEmail: hrEmail.trim() }));
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setToast("Organization preferences saved");
    router.refresh();
  }

  return (
    <section className="card-p">
      <h2 className="section-title">Work Week &amp; Time Zone</h2>
      <p className="text-muted mt-1">Used for attendance cut-offs, leave day counts and email notifications.</p>

      <form onSubmit={handleSave} className="mt-4 grid max-w-[560px] gap-5" noValidate>
        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          Time zone
          <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={FIELD}>
            {timeZones.map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
          </select>
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium text-dark dark:text-white">Working days</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((label, day) => {
              const on = workDays.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(day)}
                  className={`h-9 w-14 rounded-lg border text-sm font-medium transition-colors ${on
                    ? "border-primary-600 bg-primary-600 text-white"
                    : "border-stroke text-dark hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {workDays.length === 0 && <p className="text-xs text-rose-600">Select at least one working day</p>}
        </fieldset>

        <label className="grid gap-1.5 text-sm font-medium text-dark dark:text-white">
          HR contact email <span className="font-normal text-muted">(copied on leave and attendance emails)</span>
          <input type="email" value={hrEmail} onChange={(e) => setHrEmail(e.target.value)} placeholder="hr@company.com" className={FIELD} />
        </label>

        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        <button type="submit" disabled={saving || workDays.length === 0} className="btn-primary w-fit disabled:opacity-50">
          {saving ? "Saving…" : "Save preferences"}
        </button>
      </form>
      <Toast message={toast} />
    </section>
  );
}
