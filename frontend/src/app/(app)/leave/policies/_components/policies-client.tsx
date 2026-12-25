"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateLeaveWindow, type LeaveSettings } from "@/lib/actions/leave-settings";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { PolicyRow } from "./policy-row";

const NUM = "h-9 w-24 rounded-lg border border-gray-3 bg-transparent px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white";
const TH = "py-2 pr-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6";

export function PoliciesClient({ settings }: Readonly<{ settings: LeaveSettings }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [back, setBack] = useState(settings.leaveBackdateDays);
  const [ahead, setAhead] = useState(settings.leaveAheadDays);
  const [savingWindow, setSavingWindow] = useState(false);

  function saved(message: string) {
    setToast(message);
    router.refresh();
  }

  async function saveWindow(e: React.FormEvent) {
    e.preventDefault();
    setSavingWindow(true);
    const outcome = await runAction(() => updateLeaveWindow({ leaveBackdateDays: back, leaveAheadDays: ahead }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSavingWindow(false);
    setToast(result.ok ? "Booking window saved" : result.error);
    if (result.ok) router.refresh();
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/leave" className="hover:text-primary-600">Leave</Link>
            <span>/</span>
            <span>Policies</span>
          </div>
          <h1 className="page-title">Leave Policies</h1>
          <p className="text-muted mt-0.5">Yearly allowances and rules per leave type. Changes apply to balances immediately.</p>
        </div>
        <Link href="/leave/holidays" className="btn-secondary">Holiday calendar</Link>
      </div>

      {!settings.advanced && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800 dark:border-violet-800 dark:bg-violet-900/20 dark:text-violet-200">
          Monthly accrual, proration for new joiners and carry-forward are available on the PRO plan.{" "}
          <Link href="/upgrade" className="font-semibold underline">Upgrade</Link>
        </div>
      )}

      <section className="card-p overflow-x-auto">
        <table className="w-full min-w-[860px]">
          <thead className="border-b border-gray-3 dark:border-dark-3">
            <tr>
              <th className={TH}>Type</th>
              <th className={TH}>Active</th>
              <th className={TH}>Days / year</th>
              <th className={TH}>Paid</th>
              <th className={TH}>Needs approval</th>
              <th className={TH}>Accrual {!settings.advanced && <span className="badge badge-ai ml-1">PRO</span>}</th>
              <th className={TH}>Prorate joiners</th>
              <th className={TH}>Carry forward (max)</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {settings.policies.map((p) => <PolicyRow key={`${p.leaveType}-${JSON.stringify(p)}`} policy={p} advanced={settings.advanced} onSaved={saved} />)}
          </tbody>
        </table>
      </section>

      <section className="card-p">
        <h2 className="section-title">Booking window</h2>
        <p className="text-muted mt-1">How far back and ahead employees can book leave themselves. Leave can always be booked up to 31 December of the current year.</p>
        <form onSubmit={saveWindow} className="mt-4 flex flex-wrap items-end gap-4">
          <label className="grid gap-1 text-xs font-medium text-dark dark:text-white">
            Days in the past
            <input type="number" min={0} max={365} value={back} onChange={(e) => setBack(Number(e.target.value))} className={NUM} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-dark dark:text-white">
            Days ahead
            <input type="number" min={0} max={730} value={ahead} onChange={(e) => setAhead(Number(e.target.value))} className={NUM} />
          </label>
          <button type="submit" disabled={savingWindow} className="btn-primary disabled:opacity-50">{savingWindow ? "Saving…" : "Save window"}</button>
        </form>
      </section>
      <Toast message={toast} />
    </div>
  );
}
