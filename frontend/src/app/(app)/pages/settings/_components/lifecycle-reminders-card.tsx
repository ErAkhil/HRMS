"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { runLifecycleReminders, setLifecycleReminders, type LifecycleReminderSettings } from "@/lib/actions/lifecycle-reminders";
import { runAction } from "@/lib/run-action";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";

export function LifecycleRemindersCard({ settings }: Readonly<{ settings: LifecycleReminderSettings }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState<"toggle" | "run" | null>(null);

  async function toggle() {
    setBusy("toggle");
    const result = await runAction(() => setLifecycleReminders(!settings.enabled));
    setBusy(null);
    setToast(result.ok ? result.data.message : result.message);
    if (result.ok) router.refresh();
  }

  async function runNow() {
    setBusy("run");
    const result = await runAction(() => runLifecycleReminders());
    setBusy(null);
    setToast(result.ok ? result.data.message : result.message);
  }

  return (
    <section className="card-p" aria-labelledby="lifecycle-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-[560px]">
          <h2 id="lifecycle-title" className="section-title">Onboarding &amp; Offboarding Reminders</h2>
          <p className="text-muted mt-1">
            Each morning, managers (with HR copied) get an email the day before a new hire starts, when an onboarding checklist is overdue or
            still open a week in, and a week and a day before someone&apos;s last working day. Each reminder is sent at most once a day.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Onboarding and offboarding reminders"
          onClick={toggle}
          disabled={busy !== null}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${settings.enabled ? "bg-primary-600" : "bg-gray-4 dark:bg-dark-4"}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${settings.enabled ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
      {settings.enabled && (
        <button type="button" onClick={runNow} disabled={busy !== null} className="btn-secondary mt-4 disabled:opacity-50">
          {busy === "run" ? "Sending…" : "Send today's reminders now"}
        </button>
      )}
      <Toast message={toast} />
    </section>
  );
}
