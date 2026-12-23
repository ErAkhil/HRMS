"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { addTicketComment, type TicketComment } from "@/lib/actions/helpdesk";
import { formatWhen, fullName } from "../../_components/ticket-options";

interface Props {
  ticketId: string;
  comments: TicketComment[];
  isHr: boolean;
  closed: boolean;
}

export function TicketThread({ ticketId, comments, isHr, closed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  // The server never sends internal notes to the raiser; this only keeps them out of view if that ever changed.
  const shown = isHr ? comments : comments.filter((c) => !c.internal);
  const canWrite = isHr || !closed;
  const sendLabel = internal ? "Add note" : "Send reply";

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      const result = await addTicketComment(ticketId, body, isHr && internal);
      if (!result.ok) { setToast(result.error); return; }
      setBody("");
      setToast(internal ? "Internal note added" : "Reply sent");
      router.refresh();
    } catch {
      setToast("Failed to send. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="divider p-5">
        <h3 className="section-title">Conversation</h3>
        {isHr && <p className="text-muted">Internal notes are shown with an amber border and are never visible to the employee.</p>}
      </div>
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">No replies yet. {isHr ? "Reply to let the employee know someone is on it." : "HR will reply here."}</p>
      ) : (
        <ol className="space-y-3 p-5">
          {shown.map((c) => (
            <li
              key={c.id}
              className={c.internal
                ? "rounded-lg border-l-4 border-amber-400 bg-amber-50 p-3 dark:bg-amber-900/20"
                : "rounded-lg bg-gray-2 p-3 dark:bg-dark-2"}
            >
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-dark-5 dark:text-dark-6">
                <span className="font-medium text-dark dark:text-white">{fullName(c.author)}</span>
                <span>{formatWhen(c.createdAt)}</span>
                {c.internal && <span className="badge-warning">Internal note</span>}
              </div>
              <p className="whitespace-pre-wrap text-sm text-dark dark:text-white">{c.body}</p>
            </li>
          ))}
        </ol>
      )}
      {canWrite ? (
        <form onSubmit={handleSend} className="space-y-3 border-t border-gray-3 p-5 dark:border-dark-3">
          <label className="label-field" htmlFor="ticket-reply">{internal ? "Internal note" : "Reply"}</label>
          <textarea
            id="ticket-reply" required maxLength={5000} rows={3} value={body} onChange={(e) => setBody(e.target.value)}
            className={`input-field w-full resize-y py-2 ${internal ? "border-amber-400" : ""}`}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            {isHr ? (
              <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Internal note (HR only)
              </label>
            ) : <span />}
            <button type="submit" disabled={sending || !body.trim()} className="btn-primary disabled:opacity-60">
              {sending ? "Sending…" : sendLabel}
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-gray-3 p-5 text-sm text-dark-5 dark:border-dark-3 dark:text-dark-6">This ticket is closed. Raise a new ticket if you still need help.</p>
      )}
      <Toast message={toast} />
    </div>
  );
}
