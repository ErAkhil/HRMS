"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  commitEmployeeImport, previewEmployeeImport,
  type ImportOutcome, type ImportPreview, type ImportRowInput,
} from "@/lib/actions/employees";
import { MAX_BYTES, TEMPLATE, readEmployeeCsv } from "./csv";
import { ImportPreviewTable } from "./import-preview-table";
import { ImportSuccess } from "./import-success";
import { ActionError, SeatWarningNote } from "../../_components/seat-notice";
import type { InviteOutcome } from "../../_components/invitation-note";
import { sendInvitations } from "@/lib/actions/invitations";
import { runAction, LOAD_FAILED } from "@/lib/run-action";

const INVITE_BATCH = 500;

/** The invitations endpoint takes 500 people per call; an import may hold 2,000. */
async function inviteAll(userIds: string[]): Promise<InviteOutcome> {
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < userIds.length; i += INVITE_BATCH) {
    const result = await runAction(() => sendInvitations(userIds.slice(i, i + INVITE_BATCH)));
    if (!result.ok) return { error: sent ? `${result.message} (${sent} were sent before this)` : result.message };
    sent += result.data.sent;
    failed += result.data.failed;
  }
  if (failed) return { error: `the mail server did not accept ${failed} of ${sent + failed} emails; the Email Log shows why. ${sent} were sent.` };
  return { sent };
}

type Checked = { fileName: string; rows: ImportRowInput[]; ignored: string[]; preview: ImportPreview };

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "employees-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function ImportClient() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<{ error: string; seatLimit?: boolean } | null>(null);
  const [invite, setInvite] = useState(true);
  const [invited, setInvited] = useState<InviteOutcome | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  function pick(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(null);
    setChecked(null);
    if (file.size > MAX_BYTES) { setError({ error: "The file is larger than 5 MB." }); return; }
    startTransition(async () => {
      const read = readEmployeeCsv(await file.text());
      if (!read.ok) { setError({ error: read.error }); return; }
      // Wrapped so a refusal keeps its seatLimit flag; runAction only turns a dropped request into a message.
      const answer = await runAction(() => previewEmployeeImport(read.rows).then((value) => ({ value })), LOAD_FAILED);
      if (!answer.ok) { setError({ error: answer.message }); return; }
      const result = answer.data.value;
      if (!result.ok) { setError(result); return; }
      setChecked({ fileName: file.name, rows: read.rows, ignored: read.ignored, preview: result });
    });
  }

  function importAll() {
    if (!checked) return;
    setError(null);
    startTransition(async () => {
      const answer = await runAction(() => commitEmployeeImport(checked.rows).then((value) => ({ value })));
      if (!answer.ok) { setError({ error: answer.message }); return; }
      const result = answer.data.value;
      if (!result.ok) { setError(result); return; }
      // Everyone is already created; invitations failing only changes the message.
      setInvited(invite && result.userIds.length ? await inviteAll(result.userIds) : null);
      setOutcome(result);
      setChecked(null);
      router.refresh();
    });
  }

  if (outcome) return <ImportSuccess outcome={outcome} invite={invited} onAgain={() => setOutcome(null)} />;

  const seats = checked?.preview.seats;
  const ready = checked && checked.preview.summary.invalid === 0 && !seats?.blocked;
  return (
    <div className="space-y-5">
      <div className="card card-p space-y-3">
        <h2 className="text-base font-semibold text-dark dark:text-white">1. Prepare your file</h2>
        <p className="text-sm text-dark-5 dark:text-dark-6">
          One person per line, up to 2,000 people or 5 MB. firstName and email are required. role is EMPLOYEE, MANAGER or
          HR_ADMIN (EMPLOYEE when empty). joinDate is YYYY-MM-DD (today when empty). managerEmail may name someone in
          the file or an active colleague. Departments that don&apos;t exist yet are created. Existing people are never changed.
        </p>
        <button type="button" onClick={downloadTemplate} className="btn-secondary">Download template</button>
      </div>

      <div className="card card-p space-y-3">
        <h2 className="text-base font-semibold text-dark dark:text-white">2. Check it</h2>
        <label className="label-field" htmlFor="import-file">CSV file</label>
        <input
          id="import-file" ref={input} type="file" accept=".csv,text/csv" disabled={isPending}
          onChange={(e) => pick(e.target.files?.[0])}
          className="block text-sm text-dark file:mr-3 file:rounded-lg file:border-0 file:bg-primary-50 file:px-4 file:py-2 file:text-primary-600 dark:text-white"
        />
        {isPending && <p role="status" className="text-sm text-dark-5 dark:text-dark-6">Working…</p>}
        {error && <ActionError error={error.error} seatLimit={error.seatLimit} />}
        {seats?.blocked && (
          <ActionError
            error={`This import would put you over your plan's limit of ${seats.limit ?? 0} employees: you have ${seats.used} active and the file adds ${seats.adding}.`}
            seatLimit
          />
        )}
        {seats && !seats.blocked && seats.warn && <SeatWarningNote seats={{ ...seats, used: seats.used + seats.adding }} />}
        {checked && checked.ignored.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-400">Ignored columns: {checked.ignored.join(", ")}</p>
        )}
        {checked && <ImportPreviewTable key={checked.fileName + checked.rows.length} rows={checked.rows} preview={checked.preview} />}
      </div>

      {checked && (
        <div className="card card-p flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-dark-5 dark:text-dark-6">
            {ready
              ? "Everyone is created at once, or nobody if anything has changed since the check."
              : seats?.blocked
                ? "Upgrade your plan or import fewer people. Nothing is imported until the file fits."
                : "Fix the rows with errors in your file and choose it again. Nothing is imported until every row is ready."}
          </p>
          {ready && (
            <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
              <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} />
              Send an invitation email now
            </label>
          )}
          {ready && (
            <button type="button" onClick={importAll} disabled={isPending} className="btn-primary disabled:opacity-60">
              Import {checked.preview.summary.valid} employees
            </button>
          )}
        </div>
      )}
    </div>
  );
}
