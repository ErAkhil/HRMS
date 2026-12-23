import type { ReactNode } from "react";
import { dayLabel, formatMinutes, type GridRow } from "./hours";

interface Props {
  days: string[];
  today: string;
  /** Minutes per day from the rows as shown. */
  totals: number[];
  clocked: (number | null)[];
  children: ReactNode;
  /** An extra empty column for row actions. */
  actions?: boolean;
}

export function WeekTable({ days, today, totals, clocked, children, actions = false }: Readonly<Props>) {
  const week = totals.reduce((a, b) => a + b, 0);
  return (
    // w-0 min-w-full: the wide grid must not widen its parents (the app layout is a flex row), only scroll inside the card.
    <div className="relative w-0 min-w-full overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm tabular-nums">
        <thead>
          <tr className="thead-row">
            <th className="th">Project / task</th>
            {days.map((d) => (
              <th key={d} className={`th !text-center ${d === today ? "text-primary-600" : ""}`}>{dayLabel(d)}</th>
            ))}
            <th className="th !text-right">{actions ? "" : "Total"}</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
        <tfoot>
          <tr className="border-t border-stroke font-semibold dark:border-dark-3">
            <td className="td">Logged</td>
            {totals.map((m, i) => (
              <td key={days[i]} className={`td text-center ${m > 1440 ? "text-rose-600" : ""}`}>{m ? formatMinutes(m) : "–"}</td>
            ))}
            <td className="td text-right">{formatMinutes(week)}</td>
          </tr>
          <tr className="text-muted">
            <td className="td">Clocked (attendance)</td>
            {clocked.map((m, i) => (
              <td key={days[i]} className="td text-center">{m === null ? "–" : formatMinutes(m)}</td>
            ))}
            <td className="td text-right">{formatMinutes(clocked.reduce<number>((a, b) => a + (b ?? 0), 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Saved rows, read-only: for submitted weeks and for approvers. */
export function ReadOnlyRows({ rows, days }: Readonly<{ rows: GridRow[]; days: string[] }>) {
  if (rows.length === 0) {
    return (
      <tr><td colSpan={days.length + 2} className="td py-8 text-center text-muted">No hours logged for this week.</td></tr>
    );
  }
  return (
    <>
      {rows.map((r) => (
        <tr key={r.key} className="tr-body">
          <td className="td">
            <p className="font-medium">{r.projectName ?? "No project"}</p>
            {r.taskTitle && <p className="text-xs text-muted">{r.taskTitle}</p>}
            <p className="text-xs">
              <span className={r.billable ? "badge-success" : "badge-gray"}>{r.billable ? "Billable" : "Non-billable"}</span>
              {r.note && <span className="ml-2 text-muted">{r.note}</span>}
            </p>
          </td>
          {r.minutes.map((m, i) => <td key={days[i]} className="td text-center">{m ? formatMinutes(m) : ""}</td>)}
          <td className="td text-right font-medium">{formatMinutes(r.minutes.reduce((a, b) => a + b, 0))}</td>
        </tr>
      ))}
    </>
  );
}
