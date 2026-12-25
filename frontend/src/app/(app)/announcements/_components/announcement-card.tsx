import type { Announcement } from "@/lib/actions/announcements";

interface Props {
  announcement: Announcement;
  canManage: boolean;
  busy: boolean;
  onAcknowledge: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onViewAcks: () => void;
}

const dateOf = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function Tags({ a }: Readonly<{ a: Announcement }>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {a.pinned && <span className="badge badge-warning">Pinned</span>}
      {a.requiresAck && !a.acknowledged && (
        <span className="badge badge-info">{a.inAudience ? "Please confirm" : "Confirmation requested"}</span>
      )}
      {a.requiresAck && a.acknowledged && <span className="badge badge-success">Confirmed</span>}
      <span className="badge badge-gray">{a.departmentName ?? (a.departmentId ? "Deleted department" : "Whole company")}</span>
      {a.expired && <span className="badge badge-error">Expired</span>}
    </div>
  );
}

export function AnnouncementCard({ announcement: a, canManage, busy, onAcknowledge, onEdit, onDelete, onViewAcks }: Readonly<Props>) {
  const needsMyAck = a.requiresAck && a.inAudience && !a.acknowledged;
  const frame = a.pinned ? "border-l-4 border-l-amber-400" : "";

  return (
    <article className={`card card-p ${frame}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title break-words">{a.title}</h2>
          <p className="mt-0.5 text-muted" suppressHydrationWarning>
            Posted {dateOf(a.publishedAt)}
            {a.expiresAt && ` · ${a.expired ? "Expired" : "Expires"} ${dateOf(a.expiresAt)}`}
          </p>
        </div>
        <Tags a={a} />
      </div>

      {/* Plain text only: line breaks are kept, markup is shown as typed. */}
      <p className="mt-3 whitespace-pre-line break-words text-sm text-dark dark:text-white">{a.body}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {needsMyAck && (
          <button type="button" onClick={onAcknowledge} disabled={busy} className="btn-primary">
            {busy ? "Saving…" : "I've read this"}
          </button>
        )}
        {a.requiresAck && a.acknowledged && (
          <span className="text-sm text-emerald-600 dark:text-emerald-400" suppressHydrationWarning>
            Confirmed{a.ackAt && ` on ${dateOf(a.ackAt)}`}
          </span>
        )}
        {canManage && (
          <>
            {a.requiresAck && <button type="button" onClick={onViewAcks} className="btn-secondary">Confirmations</button>}
            <button type="button" onClick={onEdit} className="btn-secondary">Edit</button>
            <button type="button" onClick={onDelete} disabled={busy} className="btn-secondary text-rose-600">Delete</button>
          </>
        )}
      </div>
    </article>
  );
}
