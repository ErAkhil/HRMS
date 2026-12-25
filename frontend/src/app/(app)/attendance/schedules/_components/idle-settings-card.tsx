"use client";

import { useState } from "react";
import { updateIdleSettings, type IdleConfig, type IdleEmployee } from "@/lib/actions/idle";
import { FIELD, LABEL } from "./field";
import { runAction } from "@/lib/run-action";
import { IdleExemptAssign } from "./idle-exempt-assign";

type Props = { config: IdleConfig; employees: IdleEmployee[]; onDone: (message: string) => void };

/** PRO MAX: when to ask "where were you?" and when managers get a long-idle alert. */
export function IdleSettingsCard({ config, employees, onDone }: Readonly<Props>) {
  const [enabled, setEnabled] = useState(config.idleMinutes > 0);
  const [idleMinutes, setIdleMinutes] = useState(config.idleMinutes > 0 ? config.idleMinutes : 10);
  const [alertMinutes, setAlertMinutes] = useState(config.idleAlertMinutes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => updateIdleSettings({ idleMinutes: enabled ? idleMinutes : 0, idleAlertMinutes: alertMinutes }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (result.ok) onDone(enabled ? "Idle tracking saved" : "Idle tracking turned off");
    else setError(result.error);
  }

  return (
    <section className="card-p" aria-labelledby="idle-settings-title">
      <h2 id="idle-settings-title" className="section-title">Idle tracking</h2>
      <p className="text-muted mb-4 mt-0.5">
        While someone is clocked in, an idle or locked computer (Chrome/Edge) or a closed portal triggers a &quot;where were you?&quot; question.
        Break, away and other answers are taken off worked hours; meetings, calls and work count. Each person sees a notice and must acknowledge it first.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex h-9 items-center gap-2 text-sm text-dark dark:text-white">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-primary-600" />
            Track idle time
          </label>
          <label className={LABEL}>
            Ask after (minutes idle)
            <input type="number" min={5} max={240} value={idleMinutes} disabled={!enabled} onChange={(e) => setIdleMinutes(Number(e.target.value))} className={`${FIELD} w-28 disabled:opacity-50`} />
          </label>
          <label className={LABEL}>
            Alert manager after (minutes away in a day)
            <input type="number" min={10} max={480} value={alertMinutes} disabled={!enabled} onChange={(e) => setAlertMinutes(Number(e.target.value))} className={`${FIELD} w-28 disabled:opacity-50`} />
          </label>
          <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
        </div>
        {enabled && alertMinutes < idleMinutes * 2 && <p className="text-xs text-amber-600">The alert must be at least twice the idle time ({idleMinutes * 2} min).</p>}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      </form>
      {config.enabled && <IdleExemptAssign employees={employees} onDone={onDone} />}
    </section>
  );
}
