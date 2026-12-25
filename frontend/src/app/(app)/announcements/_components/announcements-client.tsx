"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { useSocket } from "@/hooks/use-socket";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import { acknowledgeAnnouncement, deleteAnnouncement, type Announcement } from "@/lib/actions/announcements";
import type { Department } from "@/lib/actions/employees";
import { AnnouncementCard } from "./announcement-card";
import { AnnouncementForm } from "./announcement-form";
import { AcksDialog } from "./acks-dialog";

interface Props {
  announcements: Announcement[];
  paging: { page: number; pageSize: number; total: number };
  departments: Department[];
  canManage: boolean;
  loadFailed: boolean;
}

const hrefFor = (page: number) => (page > 1 ? `/announcements?page=${page}` : "/announcements");

function emptyText(loadFailed: boolean, canManage: boolean) {
  if (loadFailed) return "Couldn't load announcements. Please try again.";
  return canManage
    ? "No announcements yet. Post one to share news or a policy everyone must confirm."
    : "No announcements for you right now. Company news and policies will show up here.";
}

export function AnnouncementsClient({ announcements, paging, departments, canManage, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const [viewingAcks, setViewingAcks] = useState<Announcement | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useSocket({ "announcement:new": () => router.refresh() });

  async function run(id: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    setBusyId(id);
    try {
      const result = await action();
      setToast(result.ok ? done : result.error);
    } catch {
      setToast("Something went wrong. Please try again.");
    } finally {
      setBusyId(null);
      router.refresh();
    }
  }

  function handleDelete(a: Announcement) {
    if (!window.confirm(`Delete "${a.title}"? Its confirmations are deleted too.`)) return;
    void run(a.id, () => deleteAnnouncement(a.id), "Announcement deleted");
  }

  function handleSaved(message: string) {
    setEditing(null);
    setToast(message);
    if (paging.page > 1) router.push(hrefFor(1), { scroll: false });
    else router.refresh();
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Announcements</h1>
          <p className="mt-0.5 text-muted">Company news and policies · {paging.total} total</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setEditing("new")} className="btn-primary">New announcement</button>
        )}
      </div>

      {announcements.length === 0 ? (
        <div className="card card-p text-center text-sm text-muted">{emptyText(loadFailed, canManage)}</div>
      ) : (
        <ul className="space-y-4">
          {announcements.map((a) => (
            <li key={a.id}>
              <AnnouncementCard
                announcement={a}
                canManage={canManage}
                busy={busyId === a.id}
                onAcknowledge={() => run(a.id, () => acknowledgeAnnouncement(a.id), "Thanks, confirmed")}
                onEdit={() => setEditing(a)}
                onDelete={() => handleDelete(a)}
                onViewAcks={() => setViewingAcks(a)}
              />
            </li>
          ))}
        </ul>
      )}

      <Pagination {...paging} hrefFor={hrefFor} />

      {editing && (
        <AnnouncementForm
          announcement={editing === "new" ? null : editing}
          departments={departments}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
      {viewingAcks && <AcksDialog announcement={viewingAcks} onClose={() => setViewingAcks(null)} />}

      <Toast message={toast} />
    </div>
  );
}
