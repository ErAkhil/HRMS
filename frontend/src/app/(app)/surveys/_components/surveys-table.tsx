"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { closeSurvey, deleteSurvey, type HrSurvey } from "@/lib/actions/recognition";

interface Props {
  surveys: HrSurvey[];
  onView: (survey: HrSurvey) => void;
  onMessage: (message: string) => void;
}

const dateOf = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function SurveysTable({ surveys, onView, onMessage }: Readonly<Props>) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(s: HrSurvey, kind: "close" | "delete") {
    const question = kind === "close" ? `Close "${s.title}" now? No more answers will be accepted.` : `Delete "${s.title}" and all its answers?`;
    if (!window.confirm(question)) return;
    setBusyId(s.id);
    try {
      const result = await (kind === "close" ? closeSurvey(s.id) : deleteSurvey(s.id));
      onMessage(result.ok ? (kind === "close" ? "Survey closed" : "Survey deleted") : result.error);
    } catch {
      onMessage("Something went wrong. Please try again.");
    } finally {
      setBusyId(null);
      router.refresh();
    }
  }

  if (surveys.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-muted">No surveys yet. Create one to check how the team feels.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-muted">
            <th className="px-5 py-3">Survey</th>
            <th className="px-5 py-3">Type</th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3">Responses</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-3 dark:divide-dark-3">
          {surveys.map((s) => (
            <tr key={s.id}>
              <td className="px-5 py-3">
                <p className="font-medium text-dark dark:text-white">{s.title}</p>
                <p className="text-xs text-muted">{s.question}</p>
              </td>
              <td className="px-5 py-3">{s.kind === "ENPS" ? "eNPS" : "Rating"}</td>
              <td className="px-5 py-3" suppressHydrationWarning>
                {s.open ? <span className="badge badge-success">Open until {dateOf(s.closesAt)}</span> : <span className="badge badge-gray">Closed {dateOf(s.closesAt)}</span>}
              </td>
              <td className="px-5 py-3">{s.responseCount}</td>
              <td className="px-5 py-3">
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => onView(s)} className="btn-secondary">Results</button>
                  {s.open && <button type="button" disabled={busyId === s.id} onClick={() => act(s, "close")} className="btn-secondary">Close</button>}
                  <button type="button" disabled={busyId === s.id} onClick={() => act(s, "delete")} className="btn-secondary text-rose-600">Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
