"use client";

import { useState } from "react";
import { saveAsset, type Asset } from "@/lib/actions/assets";
import { CATEGORIES, CATEGORY_LABEL, asCategory } from "./asset-options";
import { ModalFrame } from "./modal-frame";

interface Props {
  asset: Asset | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onMessage: (message: string) => void;
}

export function AssetFormModal({ asset, onClose, onSaved, onMessage }: Readonly<Props>) {
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const category = asCategory(text("category"));
    if (!category) { onMessage("Choose a category"); return; }
    const cost = text("cost");
    setSaving(true);
    try {
      const result = await saveAsset({
        tag: text("tag"),
        name: text("name"),
        category,
        serialNumber: text("serialNumber") || undefined,
        purchaseDate: text("purchaseDate") || undefined,
        cost: cost ? Number(cost) : undefined,
        notes: text("notes") || undefined,
      }, asset?.id);
      if (!result.ok) { onMessage(result.error); return; }
      onSaved(asset ? "Asset updated" : "Asset added");
    } catch {
      onMessage("Failed to save the asset. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalFrame title={asset ? `Edit ${asset.tag}` : "Add asset"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label-field" htmlFor="asset-tag">Asset tag</label>
            <input id="asset-tag" name="tag" required maxLength={50} defaultValue={asset?.tag} placeholder="e.g. LAP-0042" className="input-field h-9 w-full" />
          </div>
          <div>
            <label className="label-field" htmlFor="asset-category">Category</label>
            <select id="asset-category" name="category" required defaultValue={asset?.category ?? "LAPTOP"} className="input-field h-9 w-full">
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label-field" htmlFor="asset-name">Name</label>
          <input id="asset-name" name="name" required minLength={2} maxLength={120} defaultValue={asset?.name} placeholder="e.g. Dell Latitude 7440" className="input-field h-9 w-full" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="label-field" htmlFor="asset-serial">Serial number</label>
            <input id="asset-serial" name="serialNumber" maxLength={100} defaultValue={asset?.serialNumber ?? ""} className="input-field h-9 w-full" />
          </div>
          <div>
            <label className="label-field" htmlFor="asset-purchased">Purchase date</label>
            <input id="asset-purchased" name="purchaseDate" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={asset?.purchaseDate ?? ""} className="input-field h-9 w-full" />
          </div>
          <div>
            <label className="label-field" htmlFor="asset-cost">Cost (₹)</label>
            <input id="asset-cost" name="cost" type="number" min={0} step="0.01" defaultValue={asset?.cost ?? ""} className="input-field h-9 w-full" />
          </div>
        </div>
        <div>
          <label className="label-field" htmlFor="asset-notes">Notes</label>
          <textarea id="asset-notes" name="notes" rows={2} maxLength={1000} defaultValue={asset?.notes ?? ""} className="input-field w-full resize-none py-2" />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? "Saving…" : "Save asset"}</button>
        </div>
      </form>
    </ModalFrame>
  );
}
