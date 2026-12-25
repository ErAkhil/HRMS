"use client";

import { useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { saveAnnouncement, type Announcement } from "@/lib/actions/announcements";
import type { Department } from "@/lib/actions/employees";

interface Props {
  announcement: Announcement | null;
  departments: Department[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** "YYYY-MM-DDTHH:mm" in the browser's own time zone, for a datetime-local input. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AnnouncementForm({ announcement, departments, onClose, onSaved }: Readonly<Props>) {
  const [title, setTitle] = useState(announcement?.title ?? "");
  const [body, setBody] = useState(announcement?.body ?? "");
  const [pinned, setPinned] = useState(announcement?.pinned ?? false);
  const [requiresAck, setRequiresAck] = useState(announcement?.requiresAck ?? false);
  const [departmentId, setDepartmentId] = useState(announcement?.departmentId ?? "");
  const [expiresAt, setExpiresAt] = useState(toLocalInput(announcement?.expiresAt ?? null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await saveAnnouncement(
        { title, body, pinned, requiresAck, departmentId: departmentId || null, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null },
        announcement?.id,
      );
      if (result.ok) onSaved(!announcement ? "Announcement posted" : result.acksReset ? "Announcement updated. Everyone will be asked to confirm the new version." : "Announcement updated");
      else setError(result.error);
    } catch {
      setError("Couldn't save the announcement. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog title={announcement ? "Edit announcement" : "New announcement"} busy={saving} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="ann-title" className="label-field">Title</label>
          <input id="ann-title" required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="input-field w-full" />
        </div>
        <div>
          <label htmlFor="ann-body" className="label-field">Message</label>
          <textarea id="ann-body" required rows={6} maxLength={10_000} value={body} onChange={(e) => setBody(e.target.value)} className="input-field w-full py-2" />
          <p className="mt-1 text-xs text-muted">Plain text. Line breaks are kept.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ann-dept" className="label-field">Audience</label>
            <select id="ann-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="input-field w-full">
              <option value="">Whole company</option>
              {departmentId && !departments.some((d) => d.id === departmentId) && (
                <option value={departmentId}>Deleted department (nobody sees it)</option>
              )}
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ann-expires" className="label-field">Expires <span className="text-muted font-normal">(optional)</span></label>
            <input id="ann-expires" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="input-field w-full" />
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
            Pin to the top
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={requiresAck} onChange={(e) => setRequiresAck(e.target.checked)} />
            Everyone in the audience must confirm they have read it (for policies)
          </label>
          {announcement?.requiresAck && requiresAck && (title.trim() !== announcement.title || body.trim() !== announcement.body) && (
            <p className="text-xs text-amber-700 dark:text-amber-300">Changing the title or message clears earlier confirmations, so everyone confirms the new version.</p>
          )}
        </div>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
