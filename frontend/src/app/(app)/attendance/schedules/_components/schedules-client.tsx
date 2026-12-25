"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteWorkSchedule, type AttendanceSettings, type ScheduleEmployee, type ScheduleFallback, type WorkSchedule,
} from "@/lib/actions/attendance-setup";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { ScheduleForm } from "./schedule-form";
import { ScheduleAssign } from "./schedule-assign";
import { AttendanceRulesCard } from "./attendance-rules-card";
import { IdleSettingsCard } from "./idle-settings-card";
import { runAction } from "@/lib/run-action";
import type { IdleConfig, IdleEmployee } from "@/lib/actions/idle";

type Props = {
  settings: AttendanceSettings;
  fallback: ScheduleFallback | null;
  schedules: WorkSchedule[];
  employees: ScheduleEmployee[];
  /** PRO MAX only. */
  idle: { config: IdleConfig; employees: IdleEmployee[] } | null;
};

const summary = (s: ScheduleFallback) =>
  `${s.startTime}–${s.endTime}${s.endTime < s.startTime ? " (next day)" : ""} · ${s.breakMinutes} min break · late after ${s.lateGraceMinutes} min · early before ${s.earlyGraceMinutes} min`;

export function SchedulesClient({ settings, fallback, schedules, employees, idle }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  function done(message: string) {
    setEditing(null);
    setToast(message);
    router.refresh();
  }

  async function handleDelete(s: WorkSchedule) {
    if (!window.confirm(`Delete ${s.name}?`)) return;
    setBusy(s.id);
    const outcome = await runAction(() => deleteWorkSchedule(s.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    if (result.ok) done("Schedule deleted");
    else setToast(result.error);
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/attendance" className="hover:text-primary-600">Attendance</Link>
            <span>/</span>
            <span>Schedules</span>
          </div>
          <h1 className="page-title">Work Schedules &amp; Rules</h1>
          <p className="text-muted mt-0.5">Shift times decide who is late, who leaves early and how long a break may be.</p>
        </div>
      </div>

      <AttendanceRulesCard settings={settings} onDone={done} />

      <section className="card-p" aria-labelledby="schedules-title">
        <h2 id="schedules-title" className="section-title mb-3">Schedules</h2>
        {fallback && (
          <p className="text-muted mb-4">No schedule yet, so everyone follows <strong>{fallback.name}</strong>: {summary(fallback)}. The first schedule you add becomes the default.</p>
        )}
        <ul className="mb-4 divide-y divide-gray-3 dark:divide-dark-3">
          {schedules.map((s) => (
            <li key={s.id} className="py-3">
              {editing === s.id ? (
                <ScheduleForm initial={s} onDone={done} onCancel={() => setEditing(null)} />
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-[200px] flex-1">
                    <p className="text-sm font-semibold text-dark dark:text-white">
                      {s.name} {s.isDefault && <span className="badge badge-success ml-1">Default</span>}
                    </p>
                    <p className="text-xs text-dark-5 dark:text-dark-6">{summary(s)}</p>
                  </div>
                  <span className="text-sm text-dark-5 dark:text-dark-6">{s.employeeCount} assigned</span>
                  <button type="button" onClick={() => setEditing(s.id)} className="btn-secondary">Edit</button>
                  {!s.isDefault && (
                    <button type="button" onClick={() => handleDelete(s)} disabled={busy === s.id} className="btn-danger">
                      {busy === s.id ? "…" : "Delete"}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        <h3 className="mb-2 text-sm font-semibold text-dark dark:text-white">Add a schedule</h3>
        <ScheduleForm onDone={done} />
      </section>

      {idle && <IdleSettingsCard config={idle.config} employees={idle.employees} onDone={done} />}
      {schedules.length > 0 && <ScheduleAssign schedules={schedules} employees={employees} onDone={done} />}
      <Toast message={toast} />
    </div>
  );
}
