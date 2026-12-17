"use client";

import { useState } from "react";
import type { IdleCategory, IdleTeam } from "@/lib/actions/idle";

const LABEL: Record<IdleCategory, string> = {
  MEETING: "Meeting", CALL: "Call", WORK: "Working", BREAK: "Break", AWAY: "Away", OTHER: "Other", SKIPPED: "Skipped",
};

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function IdleTeamTable({ team }: Readonly<{ team: IdleTeam }>) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="card-p" aria-labelledby="idle-team-title">
      <h2 id="idle-team-title" className="section-title mb-3">Team on {team.date}</h2>
      {team.rows.length === 0 ? (
        <p className="text-muted">No idle time recorded for your team on this day.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-3 dark:border-dark-3">
          <table className="w-full text-sm">
            <thead className="bg-gray-1 dark:bg-dark-2">
              <tr className="text-left text-xs uppercase tracking-wide text-dark-5 dark:text-dark-6">
                <th className="px-3 py-2">Employee</th>
                <th className="px-3 py-2 text-right">Not counted</th>
                <th className="px-3 py-2 text-right">Counted as work</th>
                <th className="px-3 py-2 text-right">Skipped</th>
                <th className="px-3 py-2"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody>
              {team.rows.map((r) => {
                const expanded = open === r.employee.id;
                return (
                  <tr key={r.employee.id} className="border-t border-gray-2 align-top dark:border-dark-3">
                    <td className="px-3 py-2 text-dark dark:text-white">
                      {r.employee.firstName} {r.employee.lastName}
                      <span className="block text-xs text-dark-5 dark:text-dark-6">{r.employee.title}</span>
                      {expanded && (
                        <ul className="mt-2 space-y-1 text-xs">
                          {r.periods.map((p) => (
                            <li key={p.id} className="flex flex-wrap items-center gap-2">
                              <span>{time(p.start)}–{time(p.end)} · {p.minutes} min</span>
                              <span className={p.deducted ? "badge badge-warning" : p.category === "SKIPPED" ? "badge badge-gray" : "badge badge-success"}>{LABEL[p.category]}</span>
                              {p.source === "GAP" && <span className="text-dark-5 dark:text-dark-6">portal closed / asleep</span>}
                              {p.reason && <span className="italic text-dark-5 dark:text-dark-6">&quot;{p.reason}&quot;</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-amber-700 dark:text-amber-400">{r.deductedMinutes} min</td>
                    <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{r.workMinutes} min</td>
                    <td className="px-3 py-2 text-right">{r.skippedMinutes} min</td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => setOpen(expanded ? null : r.employee.id)} aria-expanded={expanded} className="text-xs font-medium text-primary-600 hover:underline">
                        {expanded ? "Hide" : `${r.periods.length} stretch${r.periods.length === 1 ? "" : "es"}`}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
