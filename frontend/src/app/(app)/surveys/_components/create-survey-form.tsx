"use client";

import { useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { createSurvey, type SurveyKind } from "@/lib/actions/recognition";

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

const ENPS_QUESTION = "How likely are you to recommend working here to a friend?";

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CreateSurveyForm({ onClose, onCreated }: Readonly<Props>) {
  const today = new Date();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<SurveyKind>("ENPS");
  const [question, setQuestion] = useState(ENPS_QUESTION);
  const [closesOn, setClosesOn] = useState(localDate(new Date(today.getTime() + 7 * 86_400_000)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeKind(next: SurveyKind) {
    setKind(next);
    if (next === "ENPS" && !question.trim()) setQuestion(ENPS_QUESTION);
    if (next === "RATING" && question === ENPS_QUESTION) setQuestion("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // The survey stays open to the end of the chosen day in the creator's time zone.
      const closesAt = new Date(`${closesOn}T23:59:00`).toISOString();
      const result = await createSurvey({ title, question, kind, closesAt });
      if (result.ok) onCreated();
      else setError(result.error);
    } catch {
      setError("Couldn't create the survey. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog title="New pulse survey" description="Answers are anonymous. Results show once at least 3 people answer." busy={saving} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="survey-title" className="label-field">Title</label>
          <input id="survey-title" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className="input-field w-full" />
        </div>
        <div>
          <label htmlFor="survey-kind" className="label-field">Type</label>
          <select id="survey-kind" value={kind} onChange={(e) => changeKind(e.target.value === "RATING" ? "RATING" : "ENPS")} className="input-field w-full">
            <option value="ENPS">eNPS (0–10, would you recommend working here)</option>
            <option value="RATING">Rating (1–5)</option>
          </select>
        </div>
        <div>
          <label htmlFor="survey-question" className="label-field">Question</label>
          <textarea id="survey-question" required minLength={5} maxLength={300} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} className="input-field w-full resize-none py-2" />
        </div>
        <div>
          <label htmlFor="survey-closes" className="label-field">Closes on</label>
          <input
            id="survey-closes"
            type="date"
            required
            min={localDate(today)}
            max={localDate(new Date(today.getTime() + 59 * 86_400_000))}
            value={closesOn}
            onChange={(e) => setClosesOn(e.target.value)}
            className="input-field w-full"
          />
          <p className="mt-1 text-xs text-muted">At most 60 days from today. You can close it early.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? "Creating…" : "Create survey"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
