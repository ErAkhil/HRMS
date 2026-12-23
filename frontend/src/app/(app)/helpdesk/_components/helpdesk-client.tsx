"use client";

import { useState } from "react";
import Link from "next/link";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import type { Assignee, Ticket, TicketFilters, TicketStatus } from "@/lib/actions/helpdesk";
import { RaiseTicketModal } from "./raise-ticket-modal";
import { QueueFilters } from "./queue-filters";
import { TicketsTable } from "./tickets-table";
import { STATUSES, STATUS_LABEL, helpdeskHref, type HelpdeskView } from "./ticket-options";

interface Props {
  view: HelpdeskView;
  isHr: boolean;
  tickets: Ticket[];
  paging: { page: number; pageSize: number; total: number };
  filters: TicketFilters;
  counts: Record<TicketStatus, number> | null;
  assignees: Assignee[];
  loadFailed: boolean;
}

function emptyText({ view, loadFailed, filters }: Pick<Props, "view" | "loadFailed" | "filters">) {
  if (loadFailed) return "Couldn't load tickets. Please try again.";
  const filtered = !!(filters.search || filters.status || filters.category || filters.priority || filters.assignee);
  if (view === "queue") return filtered ? "No tickets match your filters." : "No tickets yet. Questions from employees will appear here.";
  return filtered ? "None of your tickets has this status." : "You haven't raised any tickets. Use “Raise a ticket” for payroll, leave, IT or policy questions.";
}

export function HelpdeskClient({ view, isHr, tickets, paging, filters, counts, assignees, loadFailed }: Readonly<Props>) {
  const { toast, setToast } = useToast();
  const [raising, setRaising] = useState(false);
  const tab = (target: HelpdeskView, label: string) => (
    <Link
      href={helpdeskHref({ view: target })}
      aria-current={view === target ? "page" : undefined}
      className="rounded-lg px-3 py-1.5 text-sm font-medium text-dark-5 hover:bg-gray-2 aria-[current]:bg-primary-50 aria-[current]:text-primary-600 dark:text-dark-6 dark:hover:bg-dark-3 dark:aria-[current]:bg-primary-900/20 dark:aria-[current]:text-primary-300"
    >
      {label}
    </Link>
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">HR Helpdesk</h1>
          <p className="mt-0.5 text-muted">Ask HR anything and track the answer in one place</p>
        </div>
        <button type="button" onClick={() => setRaising(true)} className="btn-primary">Raise a ticket</button>
      </div>

      {isHr && <nav aria-label="Helpdesk views" className="flex gap-2">{tab("queue", "Ticket queue")}{tab("mine", "My tickets")}</nav>}

      {view === "queue" && counts && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {STATUSES.map((s) => (
            <Link key={s} href={helpdeskHref({ view: "queue", status: s })} aria-current={filters.status === s ? "true" : undefined} className="card-p card-hover aria-[current]:ring-2 aria-[current]:ring-primary-500">
              <p className="text-muted">{STATUS_LABEL[s]}</p>
              <p className="mt-1 text-2xl font-bold text-dark dark:text-white">{counts[s]}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="divider space-y-4 p-5">
          <div>
            <h3 className="section-title">{view === "queue" ? "All tickets" : "My tickets"}</h3>
            <p className="text-muted">{paging.total} result{paging.total === 1 ? "" : "s"}</p>
          </div>
          {view === "queue" && <QueueFilters filters={filters} assignees={assignees} />}
        </div>

        {tickets.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-dark-5 dark:text-dark-6">{emptyText({ view, loadFailed, filters })}</div>
        ) : (
          <TicketsTable tickets={tickets} queue={view === "queue"} />
        )}

        <div className="px-4"><Pagination {...paging} hrefFor={(page) => helpdeskHref({ ...filters, view: isHr ? view : undefined, page })} /></div>
      </div>

      {raising && <RaiseTicketModal onClose={() => setRaising(false)} onMessage={setToast} />}
      <Toast message={toast} />
    </div>
  );
}
