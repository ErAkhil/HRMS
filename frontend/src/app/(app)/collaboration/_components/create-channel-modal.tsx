"use client";

import { useState } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";

interface Props {
  /** Resolves to an error message, or null once the channel exists. */
  onCreate: (name: string, isPrivate: boolean) => Promise<string | null>;
  onClose: () => void;
}

export function CreateChannelModal({ onCreate, onClose }: Readonly<Props>) {
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleCreate() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(await onCreate(name.trim(), isPrivate));
    setSaving(false);
  }

  return (
    <ModalDialog title="Create Channel" size="md" busy={saving} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label htmlFor="channel-name" className="mb-1.5 block text-sm font-medium text-dark dark:text-white">Channel Name</label>
          <input
            id="channel-name"
            type="text"
            maxLength={100}
            placeholder="e.g. engineering, announcements"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-gray-3 bg-gray-2 px-3 py-2 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white"
          />
        </div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="mt-0.5 size-4 rounded border-gray-3 text-primary-600 focus:ring-primary-500"
          />
          <span>
            <span className="block text-sm font-medium text-dark dark:text-white">Private</span>
            <span className="block text-xs text-dark-5 dark:text-dark-6">Only you and the people you add can see it. Add them from Messages.</span>
          </span>
        </label>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      </div>
      <div className="mt-5 flex gap-3">
        <button type="button" onClick={onClose} disabled={saving} className="flex-1 rounded-xl border border-gray-3 px-4 py-2.5 text-sm font-semibold text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6">
          Cancel
        </button>
        <button type="button" onClick={handleCreate} disabled={!name.trim() || saving} className="flex-1 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
          Create
        </button>
      </div>
    </ModalDialog>
  );
}
