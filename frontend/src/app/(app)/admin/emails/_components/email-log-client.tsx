"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendTestEmail, type EmailLogEntry } from "@/lib/actions/email-logs";
import { RelativeTime } from "@/components/ui/relative-time";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";

const STATUS_BADGE: Record<EmailLogEntry["status"], { cls: string; label: string }> = {
  SENT: { cls: "badge-success", label: "Sent" },
  LOGGED: { cls: "badge-gray", label: "Logged only" },
  FAILED: { cls: "badge-error", label: "Failed" },
};

type Props = { configured: boolean; items: EmailLogEntry[] };

export function EmailLogClient({ configured, items }: Readonly<Props>) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const { toast, setToast } = useToast();

  async function handleTest() {
    setSending(true);
    const result = await runAction(() => sendTestEmail());
    setSending(false);
    setToast(result.ok ? "Test email recorded — see the top of the list" : result.message);
    if (result.ok) router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="card-p flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="section-title">Delivery</h2>
          {configured ? (
            <p className="text-muted mt-1">SMTP is configured. Emails are delivered to recipients.</p>
          ) : (
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              SMTP is not configured: emails are recorded here but not delivered. Set SMTP_HOST on the server to start sending.
            </p>
          )}
        </div>
        <button type="button" onClick={handleTest} disabled={sending} className="btn-primary disabled:opacity-50">
          {sending ? "Sending…" : "Send test email to me"}
        </button>
      </section>

      <section className="card-p overflow-x-auto">
        {items.length === 0 ? (
          <p className="text-muted rounded-lg border border-dashed border-gray-3 p-4 text-center dark:border-dark-3">
            No emails yet. They appear here as password resets, leave decisions and reminders are sent.
          </p>
        ) : (
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-stroke text-xs uppercase text-dark-5 dark:border-dark-3 dark:text-dark-6">
              <tr>
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Recipient</th>
                <th className="py-2 pr-4 font-medium">Subject</th>
                <th className="py-2 pr-4 font-medium">Event</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stroke dark:divide-dark-3">
              {items.map((item) => (
                <tr key={item.id} className="align-top text-dark dark:text-white">
                  <td className="whitespace-nowrap py-3 pr-4 text-muted"><RelativeTime value={item.createdAt} /></td>
                  <td className="py-3 pr-4">
                    {item.to}
                    {item.cc && <span className="block text-xs text-muted">cc {item.cc}</span>}
                  </td>
                  <td className="py-3 pr-4">{item.subject}</td>
                  <td className="py-3 pr-4"><code className="text-xs text-muted">{item.event}</code></td>
                  <td className="py-3">
                    <span className={`badge ${STATUS_BADGE[item.status].cls}`}>{STATUS_BADGE[item.status].label}</span>
                    {item.error && <span className="mt-1 block max-w-[220px] text-xs text-rose-600">{item.error}</span>}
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
