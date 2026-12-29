"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { runAction } from "@/lib/run-action";
import { deleteDeclaration } from "@/lib/actions/tax";
import { SECTION_LABELS, STATUS_BADGE, fyLabel, rupees, type Declaration, type MyTax } from "@/lib/actions/tax-types";
import { DeclarationModal } from "./declaration-modal";

interface Props {
  tax: MyTax;
  onMessage: (m: string) => void;
}

const statusText = (d: Declaration) => (d.status === "SUBMITTED" ? "Waiting for HR" : d.status.charAt(0) + d.status.slice(1).toLowerCase());

export function DeclarationsCard({ tax, onMessage }: Readonly<Props>) {
  const router = useRouter();
  const [editing, setEditing] = useState<Declaration | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(d: Declaration) {
    if (!window.confirm(`Delete your ${SECTION_LABELS[d.section]} declaration of ${rupees(d.amount)}?`)) return;
    setBusy(d.id);
    const result = await runAction(() => deleteDeclaration(d.id));
    setBusy(null);
    onMessage(result.ok ? "Declaration deleted" : result.message);
    if (result.ok) router.refresh();
  }

  return (
    <div className="card overflow-hidden">
      <div className="page-header divider p-5">
        <div>
          <h2 className="section-title">My declarations · {fyLabel(tax.fy)}</h2>
          <p className="text-muted">
            Savings and rent you declare, with proof. HR approves them; only approved amounts lower tax, and only in the old regime.
          </p>
        </div>
        <button onClick={() => setEditing("new")} className="btn-primary">Add declaration</button>
      </div>

      {tax.regime === "NEW" && tax.declarations.length > 0 && (
        <p className="mx-5 mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          You are on the new regime, so these declarations don&apos;t lower your tax unless you switch to the old regime.
        </p>
      )}

      {tax.declarations.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">
          No declarations for {fyLabel(tax.fy)}. Add rent, 80C, 80D and other savings if you are on (or thinking of) the old regime.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="thead-row">
                <th className="th">Section</th>
                <th className="th text-right">Declared</th>
                <th className="th text-right">Approved</th>
                <th className="th">Proof</th>
                <th className="th">Status</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {tax.declarations.map((d) => (
                <tr key={d.id} className="tr-body">
                  <td className="td">
                    <p className="font-medium text-dark dark:text-white">{SECTION_LABELS[d.section]}</p>
                    {d.description && <p className="max-w-[260px] truncate text-xs text-dark-5 dark:text-dark-6" title={d.description}>{d.description}</p>}
                  </td>
                  <td className="td text-right font-semibold">{rupees(d.amount)}</td>
                  <td className="td text-right">{d.approvedAmount == null ? "—" : rupees(d.approvedAmount)}</td>
                  <td className="td">
                    {d.documentId ? (
                      <a href={`/api/documents/${encodeURIComponent(d.documentId)}`} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline">
                        {d.documentName ?? "Open"}
                      </a>
                    ) : <span className="text-amber-600 dark:text-amber-400">Not attached</span>}
                  </td>
                  <td className="td">
                    <span className={STATUS_BADGE[d.status]}>{statusText(d)}</span>
                    {d.reviewNote && <p className="mt-1 max-w-[200px] text-xs text-dark-5 dark:text-dark-6">HR: {d.reviewNote}</p>}
                  </td>
                  <td className="td">
                    {d.status === "SUBMITTED" && (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setEditing(d)} disabled={busy === d.id} className="btn-secondary btn-sm">Edit</button>
                        <button onClick={() => remove(d)} disabled={busy === d.id}
                          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-900/20 dark:text-rose-300">
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <DeclarationModal
          key={editing === "new" ? "new" : editing.id}
          fy={tax.fy}
          declaration={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => { setEditing(null); onMessage(m); router.refresh(); }}
        />
      )}
    </div>
  );
}
