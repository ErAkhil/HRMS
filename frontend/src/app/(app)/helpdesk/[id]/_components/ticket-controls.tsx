"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { assignTicket, setTicketStatus, type Assignee, type TicketDetail, type TicketStatus } from "@/lib/actions/helpdesk";
import { moveLabel, STATUS_LABEL, formatWhen, fullName } from "../../_components/ticket-options";

export function TicketControls({ ticket, assignees }: Readonly<{ ticket: TicketDetail; assignees: Assignee[] }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState(false);

  async function act(call: () => ReturnType<typeof setTicketStatus>, done: string) {
    setBusy(true);
    try {
      const result = await call();
      setToast(result.ok ? done : result.error);
    } catch {
      setToast("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  const move = (status: TicketStatus) => act(() => setTicketStatus(ticket.id, status), `Ticket ${STATUS_LABEL[status].toLowerCase()}`);
  const assign = (assigneeId: string) => act(() => assignTicket(ticket.id, assigneeId || null), assigneeId ? "Ticket assigned" : "Ticket unassigned");
  // An assignee who has since left HR still shows, so the select never hides who holds the ticket.
  const options = ticket.assignee && !assignees.some((a) => a.id === ticket.assignee?.id)
    ? [...assignees, { id: ticket.assignee.id, name: fullName(ticket.assignee) }]
    : assignees;

  return (
    <aside className="card-p h-fit space-y-5">
      <div>
        <p className="text-muted">Status</p>
        <p className="mt-0.5 font-medium text-dark dark:text-white">{STATUS_LABEL[ticket.status]}</p>
        {ticket.resolvedAt && <p className="text-xs text-dark-5 dark:text-dark-6">Resolved {formatWhen(ticket.resolvedAt)}</p>}
      </div>

      {ticket.allowedMoves.length > 0 && (
        <div className="flex flex-col gap-2">
          {ticket.allowedMoves.map((s) => (
            <button
              key={s} type="button" disabled={busy} onClick={() => move(s)}
              className={`${s === "RESOLVED" ? "btn-primary" : "btn-secondary"} w-full disabled:opacity-60`}
            >
              {moveLabel(ticket.status, s)}
            </button>
          ))}
        </div>
      )}
      {!ticket.isHr && ticket.status === "RESOLVED" && (
        <p className="text-xs text-dark-5 dark:text-dark-6">HR marked this resolved. Reopen it if the problem is still there, or close it if you&apos;re done.</p>
      )}

      <div>
        {ticket.isHr ? (
          <>
            <label className="label-field" htmlFor="ticket-assignee">Assignee</label>
            <select id="ticket-assignee" value={ticket.assignee?.id ?? ""} disabled={busy} onChange={(e) => assign(e.target.value)} className="input-field h-9 w-full">
              <option value="">Unassigned</option>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </>
        ) : (
          <>
            <p className="text-muted">Handled by</p>
            <p className="mt-0.5 font-medium text-dark dark:text-white">{ticket.assignee ? fullName(ticket.assignee) : "Waiting for HR to pick it up"}</p>
          </>
        )}
      </div>

      <Toast message={toast} />
    </aside>
  );
}
