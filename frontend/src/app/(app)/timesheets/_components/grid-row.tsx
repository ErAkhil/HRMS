"use client";

import type { TimesheetOptions } from "@/lib/actions/timesheets";
import { dayLabel, parseHours } from "./hours";

export type EditRow = {
  key: string;
  projectId: string;
  taskId: string;
  billable: boolean;
  note: string;
  cells: string[];
  /** Names from saved entries, for a project or task no longer offered (closed project, finished task). */
  projectName: string | null;
  taskTitle: string | null;
};

interface Props {
  row: EditRow;
  index: number;
  days: string[];
  today: string;
  options: TimesheetOptions;
  onChange: (row: EditRow) => void;
  onRemove: () => void;
}

export function GridRowEditor({ row, index, days, today, options, onChange, onRemove }: Readonly<Props>) {
  const projects = row.projectId && !options.projects.some((p) => p.id === row.projectId)
    ? [...options.projects, { id: row.projectId, name: row.projectName ?? "Closed project" }]
    : options.projects;
  const offeredTasks = options.tasks.filter((t) => !row.projectId || t.projectId === row.projectId);
  const tasks = row.taskId && !offeredTasks.some((t) => t.id === row.taskId)
    ? [...offeredTasks, { id: row.taskId, title: row.taskTitle ?? "Finished task", projectId: row.projectId || null }]
    : offeredTasks;

  function pickTask(taskId: string) {
    const task = options.tasks.find((t) => t.id === taskId);
    onChange({ ...row, taskId, projectId: task?.projectId ?? row.projectId });
  }

  const label = `Row ${index + 1}`;
  return (
    <tr className="tr-body align-top">
      <td className="td min-w-[220px] space-y-1.5">
        <label className="sr-only" htmlFor={`${row.key}-project`}>{label} project</label>
        <select id={`${row.key}-project`} className="input-field h-9 w-full" value={row.projectId}
          onChange={(e) => onChange({ ...row, projectId: e.target.value, taskId: "" })}>
          <option value="">No project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="sr-only" htmlFor={`${row.key}-task`}>{label} task</label>
        <select id={`${row.key}-task`} className="input-field h-9 w-full" value={row.taskId} onChange={(e) => pickTask(e.target.value)}>
          <option value="">No task</option>
          {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={row.billable} onChange={(e) => onChange({ ...row, billable: e.target.checked })} />
            Billable
          </label>
          <label className="sr-only" htmlFor={`${row.key}-note`}>{label} note</label>
          <input id={`${row.key}-note`} className="input-field h-8 flex-1 text-xs" placeholder="Note (optional)" maxLength={500}
            value={row.note} onChange={(e) => onChange({ ...row, note: e.target.value })} />
        </div>
      </td>
      {days.map((day, i) => {
        const bad = parseHours(row.cells[i]) === null;
        return (
          <td key={day} className="td px-1.5">
            <label className="sr-only" htmlFor={`${row.key}-${day}`}>{label} hours on {dayLabel(day)}</label>
            <input
              id={`${row.key}-${day}`}
              inputMode="decimal"
              disabled={day > today}
              title={day > today ? "You can't log hours for a future day" : "Hours, like 1.5 or 1:30"}
              className={`input-field h-9 w-16 text-center disabled:opacity-40 ${bad ? "border-rose-500" : ""}`}
              value={row.cells[i]}
              aria-invalid={bad}
              onChange={(e) => onChange({ ...row, cells: row.cells.map((c, j) => (j === i ? e.target.value : c)) })}
            />
          </td>
        );
      })}
      <td className="td">
        <button type="button" onClick={onRemove} className="text-xs text-rose-600 hover:underline" aria-label={`Remove ${label}`}>
          Remove
        </button>
      </td>
    </tr>
  );
}
