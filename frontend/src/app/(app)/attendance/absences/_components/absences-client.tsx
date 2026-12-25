"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { markOnDuty, type AbsenceRow } from "@/lib/actions/attendance-corrections";
import type { ScheduleEmployee } from "@/lib/actions/attendance-setup";
import { formatLeaveDate } from "@/lib/leave-format";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { CompOffAdmin } from "./comp-off-admin";

type Props = { rows: AbsenceRow[]; manager: boolean; advanced: boolean; employees: ScheduleEmployee[]; selfId: string | null };

export function AbsencesClient({ rows, manager, advanced, employees, selfId }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const absent = rows.filter((r) => r.status === "ABSENT").length;

  async function submit(r: AbsenceRow) {
    setBusy(true);
    const outcome = await runAction(() => markOnDuty({ employeeId: r.employee.id, date: r.date, note }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(false);
    setToast(result.ok ? "Marked On Duty" : result.error);
    if (result.ok) {
      setOpen(null);
      setNote("");
      router.refresh();
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/attendance" className="hover:text-primary-600">Attendance</Link>
            <span>/</span>
            <span>Absences</span>
          </div>
          <h1 className="page-title">{manager ? "Team Absences" : "My Absences"}</h1>
          <p className="text-muted mt-0.5">
            Last 31 days · {absent} absent. Recorded after a working day ends for anyone who didn&apos;t clock in and wasn&apos;t on leave.
            {advanced ? " Wrong times can be fixed with a correction." : ""}
          </p>
        </div>
        {advanced && <Link href="/attendance/corrections" className="btn-secondary">Corrections</Link>}
      </div>

      <section className="card-p">
        {rows.length === 0 ? <p className="text-muted py-6 text-center">No absences in the last 31 days.</p> : (
          <ul className="divide-y divide-gray-3 dark:divide-dark-3">
            {rows.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-[220px] flex-1">
                    <p className="text-sm font-semibold text-dark dark:text-white">
                      {manager ? `${r.employee.firstName} ${r.employee.lastName} · ` : ""}{formatLeaveDate(r.date)}
                    </p>
                    {r.notes && <p className="text-xs text-dark-5 dark:text-dark-6">{r.notes}</p>}
                  </div>
                  {r.status === "ON_DUTY" ? <span className="badge badge-info">On Duty</span> : <span className="badge badge-error">Absent</span>}
                  {manager && advanced && r.status === "ABSENT" && r.employee.id !== selfId && (
                    <button type="button" onClick={() => { setOpen(open === r.id ? null : r.id); setNote(""); }} className="btn-secondary">Mark On Duty</button>
                  )}
                </div>
                {open === r.id && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      autoFocus
                      aria-label="On Duty reason"
                      placeholder="Reason, e.g. client visit"
                      maxLength={500}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="h-9 min-w-[240px] flex-1 rounded-lg border border-gray-3 bg-transparent px-3 text-sm dark:border-dark-3 dark:text-white"
                    />
                    <button type="button" disabled={busy || note.trim().length < 3} onClick={() => submit(r)} className="btn-primary disabled:opacity-50">Save</button>
                    <button type="button" onClick={() => setOpen(null)} className="btn-secondary">Cancel</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {employees.length > 0 && <CompOffAdmin employees={employees} selfId={selfId} onMessage={setToast} />}
      <Toast message={toast} />
    </div>
  );
}
