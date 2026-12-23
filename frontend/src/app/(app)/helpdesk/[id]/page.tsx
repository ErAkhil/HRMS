import Link from "next/link";
import { notFound } from "next/navigation";
import { getAssignees, getTicket, type Assignee } from "@/lib/actions/helpdesk";
import { orElse } from "@/lib/or-else";
import { CATEGORY_LABEL, PRIORITY_BADGE, PRIORITY_LABEL, STATUS_BADGE, STATUS_LABEL, formatWhen, fullName } from "../_components/ticket-options";
import { TicketThread } from "./_components/ticket-thread";
import { TicketControls } from "./_components/ticket-controls";

export const metadata = { title: "Ticket" };

export default async function TicketPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const ticket = await getTicket(id).catch(orElse(null));
  if (!ticket) notFound();
  const assignees = ticket.isHr ? await getAssignees().catch(orElse<Assignee[]>([])) : [];

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <Link href={ticket.isHr ? "/helpdesk" : "/helpdesk?view=mine"} className="text-sm text-primary-600 hover:underline dark:text-primary-300">← Helpdesk</Link>
          <h1 className="page-title mt-1">
            <span className="font-mono text-dark-5 dark:text-dark-6">#{ticket.number}</span> {ticket.subject}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className={STATUS_BADGE[ticket.status]}>{STATUS_LABEL[ticket.status]}</span>
            <span className={PRIORITY_BADGE[ticket.priority]}>{PRIORITY_LABEL[ticket.priority]}</span>
            <span className="badge-gray">{CATEGORY_LABEL[ticket.category]}</span>
            <span className="text-dark-5 dark:text-dark-6">Raised by {fullName(ticket.raisedBy)} · {formatWhen(ticket.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card-p">
            <p className="whitespace-pre-wrap text-sm text-dark dark:text-white">{ticket.description}</p>
          </div>
          <TicketThread ticketId={ticket.id} comments={ticket.comments} isHr={ticket.isHr} closed={ticket.status === "CLOSED"} />
        </div>
        <TicketControls ticket={ticket} assignees={assignees} />
      </div>
    </div>
  );
}
