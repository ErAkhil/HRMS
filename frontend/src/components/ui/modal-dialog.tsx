"use client";

import { useId, useLayoutEffect, useRef } from "react";

interface Props {
  title: string;
  description?: string;
  size?: "md" | "lg";
  /** Blocks Close and Escape while a save is running. */
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

const SIZES = { md: "max-w-md", lg: "max-w-lg" };

/**
 * Everything outside an open modal dialog is covered and can't be clicked, toasts included,
 * so show errors inside it.
 */
export function ModalDialog({ title, description, size = "lg", busy = false, onClose, children }: Readonly<Props>) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  // A layout effect, because close() only gives focus back to the opener while the dialog is still in the page.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("input, select, textarea")?.focus();
    return () => dialog.close();
  }, []);

  function handleCancel(e: React.SyntheticEvent<HTMLDialogElement>) {
    e.preventDefault();
    if (!busy) onClose();
  }

  // Browsers may skip "cancel" on a repeated Escape and close directly. The checks ignore our own close() above.
  function handleClosed(e: React.SyntheticEvent<HTMLDialogElement>) {
    if (e.currentTarget.isConnected && !e.currentTarget.open) onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClosed}
      // The page's space-y-* rules would otherwise replace the margin that centres it.
      className={`modal-panel !m-auto w-[calc(100%-2rem)] p-6 text-inherit backdrop:bg-black/50 ${SIZES[size]}`}
    >
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="break-words text-lg font-bold text-dark dark:text-white">{title}</h2>
          {description && <p className="text-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-dark-5 hover:bg-gray-2 disabled:opacity-60 dark:text-dark-6 dark:hover:bg-dark-3"
        >
          <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}
