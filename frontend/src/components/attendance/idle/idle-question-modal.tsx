"use client";

import { useState } from "react";
import { answerIdle, type IdleCategory } from "@/lib/actions/idle";
import { runAction } from "@/lib/run-action";
import type { PendingQuestion } from "./idle-detector";

const CHOICES: { category: IdleCategory; label: string; counts: boolean }[] = [
  { category: "MEETING", label: "In a meeting", counts: true },
  { category: "CALL", label: "On a call", counts: true },
  { category: "WORK", label: "Working away from the computer", counts: true },
  { category: "BREAK", label: "On a break", counts: false },
  { category: "AWAY", label: "Away", counts: false },
  { category: "OTHER", label: "Something else", counts: false },
];

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

type Props = { question: PendingQuestion; onDone: (message: string | null) => void };

export function IdleQuestionModal({ question, onDone }: Readonly<Props>) {
  const [other, setOther] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(category: IdleCategory) {
    if (category === "OTHER" && reason.trim().length < 3) {
      setError("Add a short reason (3+ characters)");
      return;
    }
    setSaving(true);
    setError(null);
    // Wrapped so runAction keeps the refusal whole: it carries `conflict`.
    const outcome = await runAction(async () => ({ answer: await answerIdle({ start: question.start, end: question.end, category, source: question.source, ...(category === "OTHER" ? { reason: reason.trim() } : {}) }) }));
    const result = outcome.ok ? outcome.data.answer : { ok: false as const, error: outcome.message, conflict: false };
    setSaving(false);
    if (result.ok) {
      onDone(result.data.deducted ? `${result.data.minutes} min taken off your worked time` : "Thanks — counted as work time");
      return;
    }
    // Another tab already answered this stretch.
    if (result.conflict) onDone(null);
    else setError(result.error);
  }

  return (
    <div className="modal-overlay">
      <div className="modal-panel max-w-md p-6" role="dialog" aria-modal="true" aria-labelledby="idle-q-title">
        <h2 id="idle-q-title" className="text-lg font-semibold text-dark dark:text-white">Welcome back! Where were you?</h2>
        <p className="text-muted mt-1">
          {question.source === "GAP" ? "The portal was closed or your computer was asleep" : "Your computer was idle"} from {clock(question.start)} to {clock(question.end)} ({question.minutes} min).
        </p>
        <div className="mt-4 grid gap-2">
          {CHOICES.map((c) => (
            <button
              key={c.category}
              type="button"
              disabled={saving}
              onClick={() => (c.category === "OTHER" ? setOther(true) : submit(c.category))}
              className="flex items-center justify-between rounded-lg border border-gray-3 px-4 py-2.5 text-left text-sm hover:border-primary-600 hover:bg-primary-600/5 disabled:opacity-60 dark:border-dark-3 dark:text-white"
            >
              <span>{c.label}</span>
              <span className={c.counts ? "text-xs text-emerald-600" : "text-xs text-amber-600"}>{c.counts ? "counts as work" : "not counted"}</span>
            </button>
          ))}
        </div>
        {other && (
          <div className="mt-3 flex gap-2">
            <input
              autoFocus
              aria-label="What were you doing?"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder="What were you doing?"
              className="h-9 flex-1 rounded-lg border border-gray-3 bg-transparent px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white"
            />
            <button type="button" disabled={saving} onClick={() => submit("OTHER")} className="btn-primary disabled:opacity-60">Save</button>
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-4 flex items-center justify-between border-t border-gray-3 pt-3 dark:border-dark-3">
          <p className="text-xs text-dark-5 dark:text-dark-6">Skipping counts the time as work, but your manager sees it was skipped.</p>
          <button type="button" disabled={saving} onClick={() => submit("SKIPPED")} className="btn-secondary shrink-0 disabled:opacity-60">Skip</button>
        </div>
      </div>
    </div>
  );
}
