"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteApprovalChain, saveApprovalChain, type ApprovalChain, type ApproverPerson, type ChainEmployee,
} from "@/lib/actions/approval-routing";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { ChainForm } from "./chain-form";
import { ChainAssign } from "./chain-assign";
import { runAction } from "@/lib/run-action";
import { stepLabel } from "./chain-labels";

type Props = { chains: ApprovalChain[]; approvers: ApproverPerson[]; employees: ChainEmployee[] };

export function ChainsClient({ chains, approvers, employees }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  function done(message: string) {
    setEditing(null);
    setToast(message);
    router.refresh();
  }

  async function handleDelete(c: ApprovalChain) {
    const fallback = c.isDefault ? "their manager or HR" : "the default chain";
    if (!window.confirm(`Delete ${c.name}? Its employees will follow ${fallback}.`)) return;
    setBusy(c.id);
    const outcome = await runAction(() => deleteApprovalChain(c.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    if (result.ok) done("Chain deleted");
    else setToast(result.error);
  }

  async function makeDefault(c: ApprovalChain) {
    setBusy(c.id);
    const outcome = await runAction(() => saveApprovalChain({ name: c.name, isDefault: true, steps: c.steps }, c.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    if (result.ok) done(`${c.name} is now the default`);
    else setToast(result.error);
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/leave" className="hover:text-primary-600">Leave</Link>
            <span>/</span>
            <span>Approval Chains</span>
          </div>
          <h1 className="page-title">Approval Chains</h1>
          <p className="text-muted mt-0.5">Decide who signs off leave requests, in order, with up to 3 levels.</p>
        </div>
        {editing === null && <button type="button" onClick={() => setEditing("new")} className="btn-primary">New chain</button>}
      </div>

      <section className="card-p" aria-labelledby="chains-title">
        <h2 id="chains-title" className="section-title mb-1">Chains</h2>
        <ul className="text-muted mb-4 list-disc space-y-0.5 pl-5 text-sm">
          <li>Each level must approve before the next one sees the request. Any rejection ends it.</li>
          <li>A level nobody can fill (for example, no manager) is skipped. One person never decides two levels of a request; a later level approves automatically only when nobody else could decide it.</li>
          <li>A chain applies only to the people assigned to it, unless you make it the default. Without a default, the employee&apos;s manager or HR decides.</li>
          <li>HR and super admins can decide manager and role levels. A level that names a person is decided by that person or their stand-in; HR steps in only if that person has left or lost their approver role.</li>
        </ul>
        {editing === "new" && <div className="mb-4"><ChainForm approvers={approvers} onDone={done} onCancel={() => setEditing(null)} /></div>}
        {chains.length === 0 && editing !== "new" ? (
          <p className="text-muted rounded-lg border border-dashed border-gray-3 p-4 text-center dark:border-dark-3">
            No chains yet: requests go to the employee&apos;s manager or HR.
          </p>
        ) : (
          <ul className="space-y-3">
            {chains.map((c) => (
              <li key={c.id}>
                {editing === c.id ? (
                  <ChainForm chain={c} approvers={approvers} onDone={done} onCancel={() => setEditing(null)} />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-3 p-4 dark:border-dark-3">
                    <div>
                      <p className="flex items-center gap-2 font-medium text-dark dark:text-white">
                        {c.name}
                        {c.isDefault && <span className="badge-success">Default</span>}
                      </p>
                      <p className="text-muted mt-1 text-sm">
                        {c.steps.map((s, i) => `${i + 1}. ${stepLabel(s, approvers)}${s.autoApprove ? " (auto)" : ""}`).join("  →  ")}
                      </p>
                      <p className="text-muted mt-0.5 text-xs">{c.employeeCount} employee{c.employeeCount === 1 ? "" : "s"} assigned</p>
                    </div>
                    <div className="flex gap-2">
                      {!c.isDefault && <button type="button" disabled={busy === c.id} onClick={() => makeDefault(c)} className="btn-secondary">Make default</button>}
                      <button type="button" onClick={() => setEditing(c.id)} className="btn-secondary">Edit</button>
                      <button type="button" disabled={busy === c.id} onClick={() => handleDelete(c)} className="btn-danger">Delete</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {chains.length > 0 && <ChainAssign chains={chains} employees={employees} onDone={done} />}
      <Toast message={toast} />
    </div>
  );
}
