import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAssignees, getMyTickets, getTicketQueue, type Assignee, type Ticket, type TicketFilters, type TicketQueue } from "@/lib/actions/helpdesk";
import { lastPageOf, pageParam, type Page } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { HelpdeskClient } from "./_components/helpdesk-client";
import { asCategory, asPriority, asStatus, helpdeskHref, type HelpdeskView } from "./_components/ticket-options";

export const metadata = { title: "HR Helpdesk" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function HelpdeskPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const role = session?.user?.role ?? "";
  const isHr = role === "HR_ADMIN" || role === "SUPER_ADMIN";
  const view: HelpdeskView = isHr && one(sp.view) !== "mine" ? "queue" : "mine";
  const hasProfile = !!session?.user?.employeeId;

  const filters: TicketFilters = {
    page: pageParam(sp.page),
    status: asStatus(one(sp.status)),
    ...(view === "queue" ? {
      search: one(sp.search).slice(0, 100) || undefined,
      category: asCategory(one(sp.category)),
      priority: asPriority(one(sp.priority)),
      assignee: one(sp.assignee).slice(0, 50) || undefined,
    } : {}),
  };

  const empty: Page<Ticket> = { items: [], total: 0, page: 1, pageSize: 25 };
  function loadTickets(): Promise<Page<Ticket> | TicketQueue | null> {
    if (view === "queue") return getTicketQueue(filters).catch(orElse(null));
    // An admin without an employee profile has no tickets of their own.
    if (!hasProfile) return Promise.resolve(empty);
    return getMyTickets(filters.page, filters.status).catch(orElse(null));
  }
  const [loaded, assignees] = await Promise.all([
    loadTickets(),
    view === "queue" ? getAssignees().catch(orElse<Assignee[]>([])) : Promise.resolve([]),
  ]);
  const data = loaded ?? empty;
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(helpdeskHref({ ...filters, view: isHr ? view : undefined, page: lastPage }));

  return (
    <HelpdeskClient
      view={view}
      isHr={isHr}
      tickets={data.items}
      paging={{ page: data.page, pageSize: data.pageSize, total: data.total }}
      filters={filters}
      counts={loaded && "counts" in loaded ? loaded.counts : null}
      assignees={assignees}
      loadFailed={!loaded}
    />
  );
}
