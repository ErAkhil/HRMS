"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { resolveIdleAlert, type IdleAlert } from "@/lib/actions/idle";

type Props = { alerts: IdleAlert[]; showAll: boolean; date?: string };

const describe = (a: IdleAlert) =>
  a.type === "LONG_IDLE" ? `${a.minutes} min away or on break` : `${a.minutes} min of idle time skipped`;

export function IdleAlertsList({ alerts, showAll, date }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const base = date ? `/attendance/idle?date=${date}&` : "/attendance/idle?";

  async function resolve(id: string) {
    setBusy(id);
    const outcome = await runAction(() => resolveIdleAlert(id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    setToast(result.ok ? "Alert resolved" : result.error);
    if (result.ok) router.refresh();
  }

  return (
    <section className="card-p" aria-labelledby="idle-alerts-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="idle-alerts-title" className="section-title">Alerts</h2>
        <Link href={`${base}alerts=${showAll ? "open" : "all"}`} className="text-xs font-medium text-primary-600 hover:underline">
          {showAll ? "Show open only" : "Show all"}
        </Link>
      </div>
      {alerts.length === 0 ? (
        <p className="text-muted">{showAll ? "No alerts yet." : "No open alerts."}</p>
      ) : (
        <ul className="divide-y divide-gray-2 dark:divide-dark-3">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <div>
                <p className="font-medium text-dark dark:text-white">{a.employee.firstName} {a.employee.lastName}</p>
                <p className="text-xs text-dark-5 dark:text-dark-6">{a.date} · {describe(a)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={a.type === "LONG_IDLE" ? "badge badge-warning" : "badge badge-gray"}>{a.type === "LONG_IDLE" ? "Long idle" : "Skipped"}</span>
                {a.resolvedAt ? (
                  <span className="badge badge-success">Resolved</span>
                ) : (
                  <button type="button" disabled={busy === a.id} onClick={() => void resolve(a.id)} className="btn-secondary disabled:opacity-60">
                    {busy === a.id ? "…" : "Resolve"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Toast message={toast} />
    </section>
  );
}
