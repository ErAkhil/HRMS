"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cancelDelegation, type ApproverPerson, type Delegation } from "@/lib/actions/approval-routing";
import { formatLeaveDate } from "@/lib/leave-format";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { DelegationForm } from "./delegation-form";

type Props = { delegations: Delegation[]; people: ApproverPerson[]; me: string; isAdmin: boolean; today: string };

const STATE_BADGE: Record<Delegation["state"], { cls: string; label: string }> = {
  active: { cls: "badge-success", label: "Active" },
  upcoming: { cls: "badge-info", label: "Upcoming" },
  ended: { cls: "badge-gray", label: "Ended" },
  cancelled: { cls: "badge-gray", label: "Cancelled" },
};

export function DelegationsClient({ delegations, people, me, isAdmin, today }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  function done(message: string) {
    setToast(message);
    router.refresh();
  }

  async function handleCancel(d: Delegation) {
    if (!window.confirm(`Cancel the handover from ${d.from.name} to ${d.to.name}?`)) return;
    setBusy(d.id);
    const outcome = await runAction(() => cancelDelegation(d.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    if (result.ok) done("Handover cancelled");
    else setToast(result.error);
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/leave" className="hover:text-primary-600">Leave</Link>
            <span>/</span>
            <span>Handover</span>
          </div>
          <h1 className="page-title">Approval Handover</h1>
          <p className="text-muted mt-0.5">Away for a while? Let someone else approve for you.</p>
        </div>
      </div>

      <DelegationForm people={people} me={me} isAdmin={isAdmin} today={today} onDone={done} />

      <section className="card-p overflow-x-auto" aria-labelledby="handovers-title">
        <h2 id="handovers-title" className="section-title mb-3">{isAdmin ? "All handovers" : "Your handovers"}</h2>
        {delegations.length === 0 ? (
          <p className="text-muted rounded-lg border border-dashed border-gray-3 p-4 text-center dark:border-dark-3">No handovers yet.</p>
        ) : (
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-stroke text-xs uppercase text-dark-5 dark:border-dark-3 dark:text-dark-6">
              <tr>
                <th className="py-2 pr-4 font-medium">From</th>
                <th className="py-2 pr-4 font-medium">Stand-in</th>
                <th className="py-2 pr-4 font-medium">Dates</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {delegations.map((d) => (
                <tr key={d.id} className="border-b border-gray-2 last:border-0 dark:border-dark-3">
                  <td className="py-2.5 pr-4 text-dark dark:text-white">{d.from.id === me ? "You" : d.from.name}</td>
                  <td className="py-2.5 pr-4 text-dark dark:text-white">
                    {d.to.id === me ? "You" : d.to.name}
                    {d.note && <span className="block text-xs text-dark-5 dark:text-dark-6">{d.note}</span>}
                  </td>
                  <td className="py-2.5 pr-4 text-dark-5 dark:text-dark-6">
                    {d.startDate === d.endDate ? formatLeaveDate(d.startDate) : `${formatLeaveDate(d.startDate)} — ${formatLeaveDate(d.endDate)}`}
                  </td>
                  <td className="py-2.5 pr-4"><span className={STATE_BADGE[d.state].cls}>{STATE_BADGE[d.state].label}</span></td>
                  <td className="py-2.5 text-right">
                    {d.canCancel && (
                      <button type="button" disabled={busy === d.id} onClick={() => handleCancel(d)} className="text-sm text-rose-600 hover:underline disabled:opacity-50">
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <Toast message={toast} />
    </div>
  );
}
