"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { getMyWeek, saveWeek, submitWeek, type TimesheetOptions, type TimesheetRowInput, type TimesheetWeek } from "@/lib/actions/timesheets";
import { SAVE_FAILED } from "@/lib/run-action";
import { GridRowEditor, type EditRow } from "./grid-row";
import { addDays, formatMinutes, groupEntries, parseHours, type GridRow } from "./hours";
import { ReadOnlyRows, WeekTable } from "./week-table";
import { WeekHeader } from "./week-header";

let nextKey = 0;
const newKey = () => `new-${++nextKey}`;

function toEdit(r: GridRow, withHours: boolean): EditRow {
  return {
    key: withHours ? r.key : newKey(),
    projectId: r.projectId ?? "",
    taskId: r.taskId ?? "",
    billable: r.billable,
    note: r.note,
    cells: r.minutes.map((m) => (withHours && m ? formatMinutes(m) : "")),
    projectName: r.projectName,
    taskTitle: r.taskTitle,
  };
}

const blankRow = (): EditRow => ({ key: newKey(), projectId: "", taskId: "", billable: true, note: "", cells: Array.from({ length: 7 }, () => ""), projectName: null, taskTitle: null });

/** Rows ready to send, or the first problem found. */
function toInput(rows: EditRow[]): TimesheetRowInput[] | string {
  const out: TimesheetRowInput[] = [];
  for (const r of rows) {
    const minutes = r.cells.map(parseHours);
    if (minutes.some((m) => m === null)) return "Enter hours like 1.5 or 1:30";
    const filled = minutes.map((m) => m ?? 0);
    if (filled.some((m) => m > 1440)) return "A cell can't hold more than 24 hours";
    if (filled.every((m) => m === 0)) continue;
    out.push({ projectId: r.projectId || null, taskId: r.taskId || null, billable: r.billable, note: r.note.trim() || null, minutes: filled });
  }
  return out;
}

interface Props {
  week: TimesheetWeek;
  options: TimesheetOptions;
  canApprove: boolean;
}

export function WeekClient({ week, options, canApprove }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast(4000);
  const saved = groupEntries(week.entries, week.days);
  const [rows, setRows] = useState<EditRow[]>(() => (saved.length ? saved.map((r) => toEdit(r, true)) : [blankRow()]));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const totals = week.days.map((_, i) => rows.reduce((sum, r) => sum + (parseHours(r.cells[i]) ?? 0), 0));
  const update = (next: EditRow[]) => { setRows(next); setDirty(true); };

  async function save(): Promise<boolean> {
    const input = toInput(rows);
    if (typeof input === "string") { setToast(input); return false; }
    const result = await saveWeek(week.weekStart, input);
    if (!result.ok) { setToast(result.error); return false; }
    setDirty(false);
    return true;
  }

  async function run(action: () => Promise<boolean>, done: string) {
    setBusy(true);
    try {
      if (await action()) {
        setToast(done);
        router.refresh();
      }
    } catch {
      setToast(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const handleSave = () => run(save, "Timesheet saved");
  const handleSubmit = () => run(async () => {
    if (dirty && !(await save())) return false;
    const result = await submitWeek(week.weekStart);
    if (!result.ok) setToast(result.error);
    return result.ok;
  }, "Timesheet submitted for approval");

  async function copyLastWeek() {
    setBusy(true);
    try {
      const last = await getMyWeek(addDays(week.weekStart, -7));
      const copied = groupEntries(last.entries, last.days).map((r) => toEdit({ ...r, note: "" }, false));
      if (!copied.length) setToast("Last week has no rows to copy");
      else update([...rows.filter((r) => r.cells.some((c) => c.trim()) || r.projectId || r.taskId), ...copied]);
    } catch {
      setToast("Couldn't load last week");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-container">
      <WeekHeader week={week} navigate />
      {canApprove && <Link href="/timesheets/approvals" className="text-sm text-primary-600 hover:underline">Team approvals and hours report →</Link>}

      <div className="card overflow-hidden">
        <div className="page-header divider p-5">
          <div>
            <h3 className="section-title">Hours</h3>
            <p className="text-muted">
              {formatMinutes(week.totalMinutes)} saved · {formatMinutes(week.billableMinutes)} billable
              {dirty && <span className="ml-2 text-amber-600">Unsaved changes</span>}
            </p>
          </div>
          {week.editable && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" onClick={copyLastWeek} disabled={busy}>Copy last week&apos;s rows</button>
              <button type="button" className="btn-secondary" onClick={() => update([...rows, blankRow()])} disabled={busy || rows.length >= 50}>Add row</button>
              <button type="button" className="btn-secondary" onClick={handleSave} disabled={busy || !dirty}>Save</button>
              <button type="button" className="btn-primary" onClick={handleSubmit} disabled={busy || (!dirty && week.entries.length === 0)}>Submit week</button>
            </div>
          )}
        </div>

        <WeekTable days={week.days} today={week.today} totals={week.editable ? totals : week.dayTotals} clocked={week.clockedMinutes} actions={week.editable}>
          {week.editable ? (
            rows.map((row, i) => (
              <GridRowEditor
                key={row.key}
                row={row}
                index={i}
                days={week.days}
                today={week.today}
                options={options}
                onChange={(next) => update(rows.map((r) => (r.key === row.key ? next : r)))}
                onRemove={() => update(rows.filter((r) => r.key !== row.key))}
              />
            ))
          ) : (
            <ReadOnlyRows rows={saved} days={week.days} />
          )}
        </WeekTable>
        {week.editable && (
          <p className="px-5 py-3 text-xs text-muted">Type hours as 1.5 or 1:30. Empty rows are dropped when you save. Future days open on the day.</p>
        )}
      </div>

      <Toast message={toast} />
    </div>
  );
}
