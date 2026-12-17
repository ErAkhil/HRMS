"use client";

import { useState } from "react";

type Props = { idleMinutes: number; onAccept: () => Promise<void>; onDismiss: () => void };

/** Shown until the employee acknowledges it; idle tracking stays off for them until then. */
export function IdleNotice({ idleMinutes, onAccept, onDismiss }: Readonly<Props>) {
  const [saving, setSaving] = useState(false);
  return (
    <aside aria-labelledby="idle-notice-title" className="fixed bottom-4 right-4 z-40 w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-gray-3 bg-white p-5 shadow-modal dark:border-dark-3 dark:bg-dark-2">
      <div className="flex items-start justify-between gap-3">
        <h2 id="idle-notice-title" className="text-sm font-semibold text-dark dark:text-white">Idle tracking is on in your organization</h2>
        <button type="button" onClick={onDismiss} aria-label="Remind me later" className="text-dark-5 hover:text-dark dark:text-dark-6 dark:hover:text-white">✕</button>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-dark-5 dark:text-dark-6">
        <li>Only while you are clocked in and not on a break.</li>
        <li>If your computer is idle or locked for {idleMinutes}+ minutes, we ask where you were when you return.</li>
        <li>Break, away and &quot;other&quot; time is taken off worked hours; meetings, calls and work count.</li>
        <li>No screenshots, keystrokes, browsing or app activity are recorded.</li>
      </ul>
      <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">Your browser may ask to allow idle detection. If you decline, only closed-portal or sleep gaps are asked about.</p>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            await onAccept();
            setSaving(false);
          }}
          className="btn-primary disabled:opacity-60"
        >
          {saving ? "Saving…" : "I understand"}
        </button>
      </div>
    </aside>
  );
}
