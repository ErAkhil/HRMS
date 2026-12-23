"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { issueLetter, previewLetter, type LetterPreview, type LetterTemplate } from "@/lib/actions/documents";
import { PersonSearch, type ChosenPerson } from "../../_components/person-search";

interface Props {
  templates: LetterTemplate[];
  onMessage: (message: string) => void;
}

export function IssueForm({ templates, onMessage }: Readonly<Props>) {
  const router = useRouter();
  const [person, setPerson] = useState<ChosenPerson | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [preview, setPreview] = useState<LetterPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "issue" | null>(null);

  // A preview belongs to one person and template; changing either makes it stale.
  const choosePerson = (p: ChosenPerson | null) => { setPerson(p); setPreview(null); };
  const chooseTemplate = (id: string) => { setTemplateId(id); setPreview(null); };

  async function handlePreview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!person) return onMessage("Choose an employee");
    setBusy("preview");
    try {
      const result = await previewLetter({ employeeId: person.id, templateId });
      if (result.ok) setPreview(result.preview);
      else onMessage(result.error);
    } catch {
      onMessage("Failed to preview the letter. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleIssue() {
    if (!person || !preview) return;
    setBusy("issue");
    try {
      const result = await issueLetter({ employeeId: person.id, templateId });
      if (!result.ok) return onMessage(result.error);
      onMessage(`Letter issued to ${person.name}`);
      router.push(`/documents/letter/${result.id}`);
    } catch {
      onMessage("Failed to issue the letter. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  if (templates.length === 0) {
    return <p className="text-muted">Add a template first, then come back here to issue letters from it.</p>;
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handlePreview} className="grid gap-4 md:grid-cols-2">
        <PersonSearch inputId="issue-employee" label="Employee" selected={person} onSelect={choosePerson} emptyText="Nobody chosen yet" required />
        <div>
          <label htmlFor="issue-template" className="label-field">Template</label>
          <select id="issue-template" required value={templateId} onChange={(e) => chooseTemplate(e.target.value)} className="select-field">
            <option value="" disabled>Choose a template</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button type="submit" disabled={busy !== null} className="btn-secondary mt-4 disabled:opacity-60">{busy === "preview" ? "Loading…" : "Preview"}</button>
        </div>
      </form>

      {preview && (
        <div className="rounded-lg border border-gray-3 p-5 dark:border-dark-3">
          <p className="mb-3 font-medium text-dark dark:text-white">{preview.title} · {person?.name}</p>
          <div className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded bg-gray-2 p-4 text-sm text-dark dark:bg-dark-2 dark:text-white">{preview.body}</div>
          <p className="mt-3 text-xs text-dark-5 dark:text-dark-6">The letter is saved exactly as shown. Later changes to the template or the employee&apos;s details won&apos;t change it.</p>
          <button type="button" disabled={busy !== null} onClick={handleIssue} className="btn-primary mt-3 disabled:opacity-60">{busy === "issue" ? "Issuing…" : "Issue letter"}</button>
        </div>
      )}
    </div>
  );
}
