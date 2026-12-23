import Link from "next/link";
import type { Ticket } from "@/lib/actions/helpdesk";
import { CATEGORY_LABEL, PRIORITY_BADGE, PRIORITY_LABEL, STATUS_BADGE, STATUS_LABEL, formatWhen, fullName } from "./ticket-options";

/** The queue adds who raised it and who handles it; your own list doesn't need either. */
export function TicketsTable({ tickets, queue }: Readonly<{ tickets: Ticket[]; queue: boolean }>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="thead-row">
            <th className="th">#</th>
            <th className="th">Subject</th>
            {queue && <th className="th">Raised by</th>}
            <th className="th">Category</th>
            <th className="th">Priority</th>
            <th className="th">Status</th>
            {queue && <th className="th">Assignee</th>}
            <th className="th">Updated</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => (
            <tr key={t.id} className="tr-body">
              <td className="td font-mono text-xs">#{t.number}</td>
              <td className="td max-w-[260px]">
                <Link href={`/helpdesk/${t.id}`} className="font-medium text-primary-600 hover:underline dark:text-primary-300">{t.subject}</Link>
                {!!t._count?.comments && <span className="ml-2 text-xs text-dark-5 dark:text-dark-6">{t._count.comments} repl{t._count.comments === 1 ? "y" : "ies"}</span>}
              </td>
              {queue && <td className="td">{fullName(t.raisedBy)}</td>}
              <td className="td">{CATEGORY_LABEL[t.category]}</td>
              <td className="td"><span className={PRIORITY_BADGE[t.priority]}>{PRIORITY_LABEL[t.priority]}</span></td>
              <td className="td"><span className={STATUS_BADGE[t.status]}>{STATUS_LABEL[t.status]}</span></td>
              {queue && <td className="td">{t.assignee ? fullName(t.assignee) : <span className="text-dark-5 dark:text-dark-6">Unassigned</span>}</td>}
              <td className="td text-dark-5 dark:text-dark-6">{formatWhen(t.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
