"use client";

import { useEffect, useState } from "react";
import { assignAsset, returnAsset, type Asset } from "@/lib/actions/assets";
import { findEmployees, type EmployeeMatches } from "@/lib/actions/employees";
import { fullName } from "./asset-options";
import { ModalFrame } from "./modal-frame";

const TYPING_PAUSE_MS = 250;

interface Props {
  asset: Asset;
  onClose: () => void;
  onDone: (message: string) => void;
  onMessage: (message: string) => void;
}

export function AssignModal({ asset, onClose, onDone, onMessage }: Readonly<Props>) {
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<EmployeeMatches | null>(null);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      findEmployees(search).then((found) => { if (current) setMatches(found); }, () => { if (current) setMatches(null); });
    }, search ? TYPING_PAUSE_MS : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [search]);

  async function handleAssign() {
    if (!picked) { onMessage("Choose who receives the asset"); return; }
    setSaving(true);
    try {
      const result = await assignAsset(asset.id, picked.id, notes);
      if (!result.ok) { onMessage(result.error); return; }
      onDone(`${asset.tag} assigned to ${picked.name}`);
    } catch {
      onMessage("Failed to assign the asset. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalFrame title={`Assign ${asset.tag}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-muted">{asset.name}</p>
        <div>
          <label className="label-field" htmlFor="assign-search">Employee</label>
          <p className="mb-2 text-sm text-dark dark:text-white">{picked ? picked.name : "Nobody chosen yet"}</p>
          <input
            id="assign-search" type="search" maxLength={100} value={search}
            onChange={(e) => setSearch(e.target.value)} placeholder="Search active employees by name"
            className="input-field h-9 w-full"
          />
          {matches && matches.items.length > 0 && (
            <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-gray-3 dark:border-dark-3">
              {matches.items.map((p) => (
                <li key={p.id}>
                  <button
                    type="button" aria-pressed={picked?.id === p.id} onClick={() => setPicked({ id: p.id, name: p.name })}
                    className="w-full px-3 py-2 text-left text-sm text-dark hover:bg-gray-2 aria-pressed:bg-primary-50 dark:text-white dark:hover:bg-dark-3 dark:aria-pressed:bg-primary-900/20"
                  >
                    {p.name} <span className="text-muted">· {p.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p role="status" className="mt-1 text-xs text-dark-5 dark:text-dark-6">
            {matches && matches.items.length === 0 && "Nobody matches this search."}
            {matches && matches.total > matches.items.length && `Showing ${matches.items.length} of ${matches.total}. Type to narrow the list.`}
          </p>
        </div>
        <div>
          <label className="label-field" htmlFor="assign-notes">Handover note</label>
          <input id="assign-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. With charger and bag" className="input-field h-9 w-full" />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="button" onClick={handleAssign} disabled={saving || !picked} className="btn-primary flex-1 disabled:opacity-60">{saving ? "Assigning…" : "Assign"}</button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function ReturnModal({ asset, onClose, onDone, onMessage }: Readonly<Props>) {
  const [condition, setCondition] = useState("");
  const [toRepair, setToRepair] = useState(false);
  const [saving, setSaving] = useState(false);
  const holder = asset.assignedTo ? fullName(asset.assignedTo) : "its holder";

  async function handleReturn() {
    setSaving(true);
    try {
      const result = await returnAsset(asset.id, condition, toRepair ? "IN_REPAIR" : "AVAILABLE");
      if (!result.ok) { onMessage(result.error); return; }
      onDone(`${asset.tag} returned${toRepair ? " and sent for repair" : ""}`);
    } catch {
      onMessage("Failed to return the asset. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalFrame title={`Return ${asset.tag}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-muted">Recording {asset.name} as handed back by {holder}.</p>
        <div>
          <label className="label-field" htmlFor="return-condition">Condition on return</label>
          <textarea id="return-condition" rows={2} maxLength={500} value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="e.g. Good, minor scratches on lid" className="input-field w-full resize-none py-2" />
        </div>
        <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
          <input type="checkbox" checked={toRepair} onChange={(e) => setToRepair(e.target.checked)} />
          Needs repair (mark as In repair instead of Available)
        </label>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="button" onClick={handleReturn} disabled={saving} className="btn-primary flex-1 disabled:opacity-60">{saving ? "Saving…" : "Record return"}</button>
        </div>
      </div>
    </ModalFrame>
  );
}
