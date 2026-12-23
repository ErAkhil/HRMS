"use client";

import { useState } from "react";
import { answerSurvey, type OpenSurvey } from "@/lib/actions/recognition";

interface Props {
  survey: OpenSurvey;
  onAnswered: () => void;
  onError: (message: string) => void;
}

const closesOn = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function AnswerCard({ survey, onAnswered, onError }: Readonly<Props>) {
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const scores = Array.from({ length: survey.max - survey.min + 1 }, (_, i) => survey.min + i);
  const groupId = `score-${survey.id}`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (score === null) { onError("Pick a score first"); return; }
    setSending(true);
    try {
      const result = await answerSurvey(survey.id, { score, comment: comment.trim() || undefined });
      if (result.ok) onAnswered();
      else onError(result.error);
    } catch {
      onError("Couldn't send your answer. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card card-p space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-title">{survey.title}</h3>
          <span className="text-xs text-muted" suppressHydrationWarning>Closes {closesOn(survey.closesAt)}</span>
        </div>
        <p className="mt-1 text-sm text-dark dark:text-white">{survey.question}</p>
      </div>

      <fieldset>
        <legend id={groupId} className="label-field">Your score</legend>
        <div role="radiogroup" aria-labelledby={groupId} className="flex flex-wrap gap-1.5">
          {scores.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={score === n}
              onClick={() => setScore(n)}
              className={`size-10 rounded-lg border text-sm font-semibold ${score === n ? "border-primary-600 bg-primary-600 text-white" : "border-gray-3 text-dark hover:border-primary-600 dark:border-dark-3 dark:text-white"}`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted" style={{ maxWidth: `${scores.length * 2.875}rem` }}>
          <span>{survey.kind === "ENPS" ? "Not likely" : "Poor"}</span>
          <span>{survey.kind === "ENPS" ? "Very likely" : "Excellent"}</span>
        </div>
      </fieldset>

      <div>
        <label htmlFor={`comment-${survey.id}`} className="label-field">Comment <span className="text-muted font-normal">(optional)</span></label>
        <textarea id={`comment-${survey.id}`} rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="input-field w-full resize-none py-2" />
        <p className="mt-1 text-xs text-muted">Anonymous: your name is never stored with your score or comment. Avoid details that identify you.</p>
      </div>

      <div className="flex justify-end">
        <button type="submit" disabled={sending || score === null} className="btn-primary">{sending ? "Sending…" : "Send answer"}</button>
      </div>
    </form>
  );
}
