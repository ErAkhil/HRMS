interface Props {
  pending: boolean;
  dirty: boolean;
  confirmDelete: boolean;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onClose: () => void;
  onSave: () => void;
}

export function TalentDetailActions({ pending, dirty, confirmDelete, onAskDelete, onCancelDelete, onDelete, onClose, onSave }: Readonly<Props>) {
  if (confirmDelete) {
    return (
      <div role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/40 dark:bg-rose-900/20">
        <p className="text-sm font-medium text-rose-700 dark:text-rose-300">This removes everything they sent. It can&rsquo;t be undone.</p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onCancelDelete} disabled={pending} className="btn-secondary">Keep it</button>
          <button type="button" onClick={onDelete} disabled={pending} className="btn-danger disabled:opacity-60">
            {pending ? "Deleting…" : "Yes, delete permanently"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
      <button type="button" onClick={onAskDelete} disabled={pending} className="btn-ghost text-rose-600 hover:text-rose-700 dark:text-rose-400">
        Delete permanently
      </button>
      <div className="flex gap-2">
        <button type="button" onClick={onClose} disabled={pending} className="btn-secondary">Close</button>
        <button type="button" onClick={onSave} disabled={pending || !dirty} className="btn-primary disabled:opacity-60">
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
