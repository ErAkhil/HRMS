"use client";

import { useState } from "react";
import { saveLetterTemplate, type LetterKind, type LetterTemplate } from "@/lib/actions/documents";
import { KINDS, KIND_LABELS } from "../../_components/document-options";

const CHEAT_SHEET: [string, string][] = [
  ["{{employee.name}}", "Full name"],
  ["{{employee.firstName}}", "First name"],
  ["{{employee.code}}", "Employee code"],
  ["{{employee.title}}", "Job title"],
  ["{{employee.department}}", "Department"],
  ["{{employee.startDate}}", "Joining date"],
  ["{{employee.endDate}}", "Last working day"],
  ["{{employee.endDateOrPresent}}", "Last working day, or \"present\""],
  ["{{employee.annualSalary}}", "Annual gross salary (INR)"],
  ["{{manager.name}}", "Manager's name"],
  ["{{company.name}}", "Company name"],
  ["{{today}}", "Today's date"],
  ["{{issuer.name}}", "Your name"],
];

interface Props {
  template: LetterTemplate | null;
  onSaved: (message: string) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

export function TemplateEditor({ template, onSaved, onCancel, onError }: Readonly<Props>) {
  const [kind, setKind] = useState<LetterKind>(template?.kind ?? "CUSTOM");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setSaving(true);
    try {
      const result = await saveLetterTemplate({ name: String(data.get("name") ?? ""), kind, body: String(data.get("body") ?? "") }, template?.id);
      if (result.ok) onSaved(template ? "Template saved" : "Template added");
      else onError(result.error);
    } catch {
      onError("Failed to save the template. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tpl-name" className="label-field">Template name</label>
            <input id="tpl-name" name="name" required maxLength={120} defaultValue={template?.name} className="input-field" />
          </div>
          <div>
            <label htmlFor="tpl-kind" className="label-field">Letter type</label>
            <select id="tpl-kind" value={kind} onChange={(e) => setKind(e.target.value as LetterKind)} className="select-field">
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="tpl-body" className="label-field">Letter text</label>
          <textarea id="tpl-body" name="body" required maxLength={20_000} rows={16} defaultValue={template?.body} className="input-field font-mono text-sm" />
          <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Plain text. Line breaks are kept when the letter is printed.</p>
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">{saving ? "Saving…" : "Save template"}</button>
          <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
        </div>
      </div>
      <aside className="rounded-lg bg-gray-2 p-4 text-sm dark:bg-dark-2" aria-label="Placeholders">
        <p className="mb-2 font-medium text-dark dark:text-white">Placeholders</p>
        <p className="mb-3 text-xs text-dark-5 dark:text-dark-6">Filled in when you issue the letter. Anything else in double braces is refused.</p>
        <dl className="space-y-1.5">
          {CHEAT_SHEET.map(([code, meaning]) => (
            <div key={code}>
              <dt><code className="text-xs text-primary-600">{code}</code></dt>
              <dd className="text-xs text-dark-5 dark:text-dark-6">{meaning}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </form>
  );
}
