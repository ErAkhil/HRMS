"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { deleteTalentIntroduction, updateTalentIntroduction, type TalentIntroduction, type TalentStatus } from "@/lib/actions/careers";
import { STATUS_OPTIONS, areaLabel } from "@/app/(marketing)/careers/_data/talent-areas";
import { StatusBadge } from "./talent-table";
import { TalentDetailActions } from "./talent-detail-actions";
import { runAction } from "@/lib/run-action";

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="grid grid-cols-3 gap-3 py-1.5 text-sm">
      <dt className="text-dark-5 dark:text-dark-6">{label}</dt>
      <dd className="col-span-2 break-words text-dark dark:text-white">{children}</dd>
    </div>
  );
}

function ExternalLink({ href }: Readonly<{ href: string | null }>) {
  if (!href) return <>—</>;
  return <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary-600 hover:underline">{href}</a>;
}

export function TalentDetail({ item, closeHref }: Readonly<{ item: TalentIntroduction; closeHref: string }>) {
  const router = useRouter();
  const [status, setStatus] = useState<TalentStatus>(item.status);
  const [note, setNote] = useState(item.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const dirty = status !== item.status || note.trim() !== (item.note ?? "");

  function close() {
    router.push(closeHref, { scroll: false });
  }

  function save() {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const res = await runAction(() => updateTalentIntroduction(item.id, { status, note: note.trim() }));
      if (!res.ok) { setError(res.message); return; }
      setSaved(true);
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      const res = await runAction(() => deleteTalentIntroduction(item.id));
      if (!res.ok) { setError(res.message); return; }
      router.push(closeHref, { scroll: false });
      router.refresh();
    });
  }

  return (
    <ModalDialog title={item.name} description={`Received ${dateFmt.format(new Date(item.createdAt))}`} busy={pending} onClose={close}>
      <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
        <div className="flex items-center gap-2"><StatusBadge status={item.status} /></div>
        <dl className="divide-y divide-gray-3 dark:divide-dark-3">
          <Row label="Email"><a href={`mailto:${item.email}`} className="text-primary-600 hover:underline">{item.email}</a></Row>
          <Row label="Phone">{item.phone ?? "—"}</Row>
          <Row label="Area">{areaLabel(item.area)}</Row>
          <Row label="Role they'd like">{item.roleTitle ?? "—"}</Row>
          <Row label="Experience">{item.experienceYears === null ? "—" : `${item.experienceYears} years`}</Row>
          <Row label="Location">{item.location ?? "—"}</Row>
          <Row label="LinkedIn"><ExternalLink href={item.linkedinUrl} /></Row>
          <Row label="Portfolio / GitHub"><ExternalLink href={item.portfolioUrl} /></Row>
        </dl>

        <div>
          <h3 className="mb-1.5 text-sm font-semibold text-dark dark:text-white">Their introduction</h3>
          <p className="whitespace-pre-wrap rounded-lg bg-gray-2 p-3 text-sm text-dark dark:bg-dark-3 dark:text-white">{item.intro}</p>
        </div>

        <div className="grid gap-4">
          <div>
            <label htmlFor="talent-status" className="label-field">Status</label>
            <select id="talent-status" value={status} onChange={(e) => setStatus(e.target.value as TalentStatus)} className="select-field">
              {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="talent-note" className="label-field">Internal note</label>
            <textarea
              id="talent-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
              className="input-field resize-y" placeholder="Only super admins see this note."
            />
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        {saved && !dirty && <p role="status" className="text-sm text-emerald-600">Saved.</p>}
      </div>

      <TalentDetailActions
        pending={pending} dirty={dirty} confirmDelete={confirmDelete}
        onAskDelete={() => setConfirmDelete(true)} onCancelDelete={() => setConfirmDelete(false)}
        onDelete={remove} onClose={close} onSave={save}
      />
    </ModalDialog>
  );
}
