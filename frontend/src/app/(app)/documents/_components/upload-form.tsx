"use client";

import { useRef, useState } from "react";
import { uploadDocument, type DocumentCategory } from "@/lib/actions/documents";
import { ACCEPTED_TYPES, CATEGORIES, CATEGORY_LABELS, MAX_FILE_BYTES, type AcceptedType } from "./document-options";
import { PersonSearch, type ChosenPerson } from "./person-search";

type Owner = "me" | "employee" | "company";

interface Props {
  isHr: boolean;
  hasProfile: boolean;
  onDone: (message: string, uploaded: boolean) => void;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // A data URL is "data:<type>;base64,<data>"; the API wants only the data.
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

const isAccepted = (type: string): type is AcceptedType => (ACCEPTED_TYPES as readonly string[]).includes(type);

export function UploadForm({ isHr, hasProfile, onDone }: Readonly<Props>) {
  const formRef = useRef<HTMLFormElement>(null);
  const [owner, setOwner] = useState<Owner>(hasProfile ? "me" : "employee");
  const [person, setPerson] = useState<ChosenPerson | null>(null);
  const [category, setCategory] = useState<DocumentCategory>("ID_PROOF");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return onDone("Choose a file to upload", false);
    if (!isAccepted(file.type)) return onDone("Upload a PDF, PNG, JPEG or WEBP file", false);
    if (file.size > MAX_FILE_BYTES) return onDone("The file is larger than 2 MB", false);
    if (owner === "employee" && !person) return onDone("Choose the employee this document belongs to", false);

    setSaving(true);
    try {
      const result = await uploadDocument({
        category,
        name: String(data.get("name") ?? ""),
        fileName: file.name,
        mimeType: file.type,
        dataBase64: await readAsBase64(file),
        ...(owner === "employee" && person ? { employeeId: person.id } : {}),
        ...(owner === "company" ? { company: true } : {}),
      });
      if (result.ok) {
        formRef.current?.reset();
        setPerson(null);
      }
      onDone(result.ok ? "Document uploaded" : result.error, result.ok);
    } catch {
      onDone("Failed to upload the document. Please try again.", false);
    } finally {
      setSaving(false);
    }
  }

  if (!isHr && !hasProfile) {
    return <p className="text-muted">Your account has no employee profile, so you can&apos;t upload documents. Ask HR to link one.</p>;
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      {isHr && (
        <fieldset className="sm:col-span-2">
          <legend className="label-field">Document for</legend>
          <div className="flex flex-wrap gap-4 text-sm text-dark dark:text-white">
            {hasProfile && <label className="flex items-center gap-2"><input type="radio" name="owner" checked={owner === "me"} onChange={() => setOwner("me")} /> Myself</label>}
            <label className="flex items-center gap-2"><input type="radio" name="owner" checked={owner === "employee"} onChange={() => setOwner("employee")} /> An employee</label>
            <label className="flex items-center gap-2">
              <input type="radio" name="owner" checked={owner === "company"} onChange={() => { setOwner("company"); setCategory("POLICY"); }} /> The whole company
            </label>
          </div>
        </fieldset>
      )}
      {isHr && owner === "employee" && (
        <div className="sm:col-span-2">
          <PersonSearch inputId="upload-employee" label="Employee" selected={person} onSelect={setPerson} emptyText="Nobody chosen yet" required />
        </div>
      )}
      <div>
        <label htmlFor="doc-name" className="label-field">Name</label>
        <input id="doc-name" name="name" required maxLength={120} placeholder="e.g. PAN card" className="input-field" />
      </div>
      <div>
        <label htmlFor="doc-category" className="label-field">Category</label>
        <select id="doc-category" value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="select-field">
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="doc-file" className="label-field">File</label>
        <input id="doc-file" name="file" type="file" required accept={ACCEPTED_TYPES.join(",")} className="input-field" />
        <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">PDF, PNG, JPEG or WEBP, up to 2 MB.</p>
      </div>
      <div className="sm:col-span-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">{saving ? "Uploading…" : "Upload"}</button>
      </div>
    </form>
  );
}
