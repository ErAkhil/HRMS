"use client";

import { useState, useTransition } from "react";
import { getCompOffs, setCompOffRevoked, type CompOffCredit, type ScheduleEmployee } from "@/lib/actions/attendance-setup";
import { runAction, LOAD_FAILED } from "@/lib/run-action";
import { formatLeaveDate } from "@/lib/leave-format";

type Props = { employees: ScheduleEmployee[]; selfId: string | null; onMessage: (message: string) => void };

/** HR view of one person's comp-off credits, to revoke ones earned by mistake. */
export function CompOffAdmin({ employees, selfId, onMessage }: Readonly<Props>) {
  const [employeeId, setEmployeeId] = useState("");
  const [credits, setCredits] = useState<CompOffCredit[] | null>(null);
  const [isPending, startTransition] = useTransition();

  function load(id: string) {
    setEmployeeId(id);
    if (!id) return setCredits(null);
    startTransition(async () => {
      const loaded = await runAction(() => getCompOffs(id), LOAD_FAILED);
      if (loaded.ok) setCredits(loaded.data);
      else onMessage(loaded.message);
    });
  }

  function toggle(c: CompOffCredit) {
    startTransition(async () => {
      const outcome = await runAction(() => setCompOffRevoked(c.id, !c.revoked));
      onMessage(outcome.ok ? (c.revoked ? "Comp-off restored" : "Comp-off revoked") : outcome.message);
      if (!outcome.ok) return;
      const loaded = await runAction(() => getCompOffs(employeeId), LOAD_FAILED);
      if (loaded.ok) setCredits(loaded.data);
    });
  }

  return (
    <section className="card-p" aria-labelledby="compoff-admin-title">
      <h2 id="compoff-admin-title" className="section-title">Comp-off credits</h2>
      <p className="text-muted mb-3 mt-0.5">Earned automatically for work on days off and holidays.</p>
      <label className="grid max-w-sm gap-1 text-xs font-medium text-dark dark:text-white">
        Employee
        <select value={employeeId} onChange={(e) => load(e.target.value)} className="h-9 rounded-lg border border-gray-3 bg-transparent px-3 text-sm dark:border-dark-3 dark:text-white">
          <option value="">Choose…</option>
          {employees.filter((e) => e.id !== selfId).map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}
        </select>
      </label>
      {credits && (credits.length === 0 ? <p className="text-muted mt-3">No comp-off earned.</p> : (
        <ul className="mt-3 divide-y divide-gray-3 dark:divide-dark-3">
          {credits.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="flex-1 text-dark dark:text-white">{formatLeaveDate(c.date)} · {c.days} day{c.days === 1 ? "" : "s"}</span>
              <span className="text-dark-5 dark:text-dark-6">{c.expiresOn ? `expires ${formatLeaveDate(c.expiresOn)}` : "never expires"}</span>
              {c.revoked && <span className="badge badge-error">Revoked</span>}
              <button type="button" disabled={isPending} onClick={() => toggle(c)} className="btn-secondary">{c.revoked ? "Restore" : "Revoke"}</button>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
