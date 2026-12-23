"use client";

import { useState } from "react";
import { addStarterTemplates, deleteLetterTemplate, type LetterTemplate } from "@/lib/actions/documents";
import { KIND_LABELS } from "../../_components/document-options";
import { TemplateEditor } from "./template-editor";

interface Props {
  templates: LetterTemplate[] | null;
  onMessage: (message: string) => void;
  onChanged: () => void;
}

export function TemplatesSection({ templates, onMessage, onChanged }: Readonly<Props>) {
  const [editing, setEditing] = useState<LetterTemplate | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(key: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) {
    setBusy(key);
    try {
      const result = await action();
      onMessage(result.ok ? success : result.error);
      if (result.ok) onChanged();
    } catch {
      onMessage("Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  function remove(t: LetterTemplate) {
    if (!window.confirm(`Delete the template "${t.name}"? Letters already issued from it stay as they are.`)) return;
    void act(t.id, () => deleteLetterTemplate(t.id), "Template deleted");
  }

  return (
    <section className="card overflow-hidden">
      <div className="page-header divider p-5">
        <div>
          <h2 className="section-title">Templates</h2>
          <p className="text-muted">Write a letter once and fill in each person&apos;s details when you issue it.</p>
        </div>
        {editing === null && <button type="button" onClick={() => setEditing("new")} className="btn-primary">New template</button>}
      </div>

      {editing !== null && (
        <div className="divider p-5">
          <TemplateEditor
            key={editing === "new" ? "new" : editing.id}
            template={editing === "new" ? null : editing}
            onSaved={(message) => { setEditing(null); onMessage(message); onChanged(); }}
            onCancel={() => setEditing(null)}
            onError={onMessage}
          />
        </div>
      )}

      {templates === null && <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load templates. Please try again.</p>}

      {templates?.length === 0 && (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-dark-5 dark:text-dark-6">No templates yet. Start from ready-made experience, relieving and salary certificate letters, then adjust the wording.</p>
          <button
            type="button"
            disabled={busy === "starter"}
            onClick={() => act("starter", addStarterTemplates, "Starter templates added")}
            className="btn-primary mt-4 disabled:opacity-60"
          >
            {busy === "starter" ? "Adding…" : "Add starter templates"}
          </button>
        </div>
      )}

      {!!templates?.length && (
        <ul className="divide-y divide-gray-3 dark:divide-dark-3">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="font-medium text-dark dark:text-white">{t.name}</p>
                <p className="text-xs text-dark-5 dark:text-dark-6">{KIND_LABELS[t.kind]}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(t)} className="btn-secondary btn-sm">Edit</button>
                <button type="button" disabled={busy === t.id} onClick={() => remove(t)} className="btn-danger btn-sm disabled:opacity-60">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
