"use client";

import { useState, useTransition } from "react";
import { runAction } from "@/lib/run-action";
import { addDeclaration, updateDeclaration, uploadTaxProof, type DeclarationInput } from "@/lib/actions/tax";
import { SECTION_LABELS, TAX_SECTIONS, asSection, type Declaration, type TaxSection } from "@/lib/actions/tax-types";

interface Props {
  fy: number;
  declaration?: Declaration;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const ACCEPTED = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
type Accepted = (typeof ACCEPTED)[number];
const isAccepted = (t: string): t is Accepted => (ACCEPTED as readonly string[]).includes(t);
const MAX_BYTES = 2 * 1024 * 1024;

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // A data URL is "data:<type>;base64,<data>"; the API wants only the data.
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export function DeclarationModal({ fy, declaration, onClose, onSaved }: Readonly<Props>) {
  const [section, setSection] = useState<TaxSection>(declaration?.section ?? "SEC_80C");
  const [amount, setAmount] = useState(declaration ? String(declaration.amount) : "");
  const [description, setDescription] = useState(declaration?.description ?? "");
  const [metroCity, setMetroCity] = useState(declaration?.metroCity ?? false);
  const [landlordPan, setLandlordPan] = useState(declaration?.landlordPan ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const isRent = section === "RENT_HRA";

  async function proofId(): Promise<{ ok: true; id?: string } | { ok: false; error: string }> {
    if (!file) return { ok: true, id: declaration?.documentId ?? undefined };
    if (!isAccepted(file.type)) return { ok: false, error: "Upload a PDF, PNG, JPEG or WEBP file" };
    if (file.size > MAX_BYTES) return { ok: false, error: "The file is larger than 2 MB" };
    const uploaded = await uploadTaxProof({
      name: `${SECTION_LABELS[section]} proof`.slice(0, 120),
      fileName: file.name,
      mimeType: file.type,
      dataBase64: await readAsBase64(file),
    });
    return uploaded.ok ? { ok: true, id: uploaded.id } : uploaded;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const proof = await runAction(proofId, "Couldn't upload the proof. Try again.");
      if (!proof.ok) { setError(proof.message); return; }
      const data: DeclarationInput = {
        fy,
        section,
        amount: Number(amount),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(isRent ? { metroCity } : {}),
        ...(isRent && landlordPan.trim() ? { landlordPan: landlordPan.trim() } : {}),
        ...(proof.data.id ? { documentId: proof.data.id } : {}),
      };
      const result = await runAction(() => (declaration ? updateDeclaration(declaration.id, data) : addDeclaration(data)));
      if (!result.ok) { setError(result.message); return; }
      onSaved(declaration ? "Declaration updated" : "Declaration sent to HR");
    });
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={handleSubmit} className="modal-panel max-w-md space-y-4 p-6" role="dialog" aria-labelledby="decl-title">
        <h3 id="decl-title" className="section-title">{declaration ? "Edit declaration" : "Add declaration"}</h3>
        <div>
          <label htmlFor="decl-section" className="label-field">Section</label>
          <select id="decl-section" value={section} onChange={(e) => setSection(asSection(e.target.value) ?? "OTHER")} className="input-field h-9 w-full">
            {TAX_SECTIONS.map((s) => <option key={s} value={s}>{SECTION_LABELS[s]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="decl-amount" className="label-field">{isRent ? "Rent for the year (₹)" : "Amount for the year (₹)"}</label>
          <input id="decl-amount" type="number" min={1} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field h-9 w-full" />
        </div>
        {isRent && (
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
              <input type="checkbox" checked={metroCity} onChange={(e) => setMetroCity(e.target.checked)} />
              Home is in a metro city
            </label>
            <div>
              <label htmlFor="decl-pan" className="label-field">Landlord PAN</label>
              <input id="decl-pan" maxLength={10} value={landlordPan} onChange={(e) => setLandlordPan(e.target.value.toUpperCase())} className="input-field h-9 w-full" />
            </div>
            <p className="col-span-2 text-xs text-dark-5 dark:text-dark-6">Landlord PAN is needed when the rent is above ₹1 lakh a year. Metro: Delhi, Mumbai, Kolkata, Chennai.</p>
          </div>
        )}
        <div>
          <label htmlFor="decl-desc" className="label-field">Details (optional)</label>
          <input id="decl-desc" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. PPF and ELSS" className="input-field h-9 w-full" />
        </div>
        <div>
          <label htmlFor="decl-proof" className="label-field">Proof (PDF or image, up to 2 MB)</label>
          <input id="decl-proof" type="file" accept={ACCEPTED.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
          {declaration?.documentName && !file && <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">Attached: {declaration.documentName}. Choose a file to replace it.</p>}
          <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">It is saved in your documents as a tax proof.</p>
        </div>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary flex-1 disabled:opacity-60">{isPending ? "Saving…" : declaration ? "Save" : "Send to HR"}</button>
        </div>
      </form>
    </div>
  );
}
