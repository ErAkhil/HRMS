"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteHoliday, type Holiday } from "@/lib/actions/leave-settings";
import { formatLeaveDate } from "@/lib/leave-format";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { HolidayForm } from "./holiday-form";

const WEEKDAY = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

type Props = { year: number; holidays: Holiday[]; canManage: boolean };

export function HolidaysClient({ year, holidays, canManage }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  function done(message: string) {
    setEditing(null);
    setToast(message);
    router.refresh();
  }

  async function handleDelete(h: Holiday) {
    if (!window.confirm(`Delete ${h.name}? Leave already booked over this date will be recounted. If the day has passed, nobody will be marked absent on it automatically.`)) return;
    setBusy(h.id);
    const outcome = await runAction(() => deleteHoliday(h.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    if (result.ok) done(result.note ? `Holiday deleted. ${result.note}` : "Holiday deleted");
    else setToast(result.error);
  }

  const fixed = holidays.filter((h) => !h.optional).length;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/leave" className="hover:text-primary-600">Leave</Link>
            <span>/</span>
            <span>Holidays</span>
          </div>
          <h1 className="page-title">Holiday Calendar {year}</h1>
          <p className="text-muted mt-0.5">
            {fixed} company holiday{fixed === 1 ? "" : "s"} · {holidays.length - fixed} optional. Holidays don&apos;t count against leave.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/leave/holidays?year=${year - 1}`} className="btn-secondary" aria-label="Previous year">← {year - 1}</Link>
          <Link href={`/leave/holidays?year=${year + 1}`} className="btn-secondary" aria-label="Next year">{year + 1} →</Link>
        </div>
      </div>

      {canManage && (
        <section className="card-p">
          <h2 className="section-title mb-3">Add a holiday</h2>
          <HolidayForm defaultDate={`${year}-01-01`} onDone={done} />
        </section>
      )}

      <section className="card-p">
        {holidays.length === 0 ? (
          <p className="text-muted py-8 text-center">No holidays in {year} yet.{canManage ? " Add your company holidays above." : ""}</p>
        ) : (
          <ul className="divide-y divide-gray-3 dark:divide-dark-3">
            {holidays.map((h) => (
              <li key={h.id} className="py-3">
                {editing === h.id ? (
                  <HolidayForm initial={h} defaultDate={h.date} onDone={done} onCancel={() => setEditing(null)} />
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="w-28 shrink-0">
                      <p className="text-sm font-semibold text-dark dark:text-white">{formatLeaveDate(h.date)}</p>
                      <p className="text-xs text-dark-5 dark:text-dark-6">{WEEKDAY(h.date)}</p>
                    </div>
                    <p className="flex-1 text-sm text-dark dark:text-white">{h.name}</p>
                    {h.optional ? <span className="badge badge-warning">Optional</span> : <span className="badge badge-success">Holiday</span>}
                    {canManage && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setEditing(h.id)} className="btn-secondary">Edit</button>
                        <button type="button" onClick={() => handleDelete(h)} disabled={busy === h.id} className="btn-danger">
                          {busy === h.id ? "…" : "Delete"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast message={toast} />
    </div>
  );
}
