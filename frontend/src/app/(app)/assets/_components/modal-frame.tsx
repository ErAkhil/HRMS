"use client";

import type { ReactNode } from "react";

export function ModalFrame({ title, onClose, children }: Readonly<{ title: string; onClose: () => void; children: ReactNode }>) {
  return (
    <div className="modal-overlay">
      <div role="dialog" aria-modal="true" aria-label={title} className="modal-panel max-w-lg p-6">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="section-title">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-dark-5 hover:text-dark dark:text-dark-6">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
