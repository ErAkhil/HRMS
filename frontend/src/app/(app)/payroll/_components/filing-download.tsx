"use client";

import { useState, useTransition } from "react";
import { runAction } from "@/lib/run-action";
import { downloadCsv, fileType } from "@/lib/download";
import type { FilingFile, FilingWarning } from "@/lib/actions/payroll-filings";

type Load = () => Promise<{ ok: true; file: FilingFile } | { ok: false; error: string }>;

export function FilingWarnings({ warnings, title }: Readonly<{ warnings: FilingWarning[]; title: string }>) {
  if (warnings.length === 0) return null;
  return (
    <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
      <p className="font-medium">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {warnings.map((w, i) => (
          <li key={`${w.employeeCode}-${i}`}>
            {w.employeeCode || w.name ? <span className="font-medium">{[w.name, w.employeeCode].filter(Boolean).join(" · ")}: </span> : null}
            {w.issue}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One file to download: the button, a help line, then what the file left out. */
export function FilingDownload({ label, help, load, disabled = false }: Readonly<{ label: string; help: string; load: Load; disabled?: boolean }>) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Pick<FilingFile, "fileName" | "rows" | "warnings"> | null>(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await runAction(load, "Couldn't make the file. Check your connection and try again.");
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const { file } = result.data;
      if (file.rows > 0) downloadCsv(file.fileName, file.content, fileType(file.fileName));
      setDone({ fileName: file.fileName, rows: file.rows, warnings: file.warnings });
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-gray-3 p-4 dark:border-dark-3">
      <button type="button" onClick={handleClick} disabled={isPending || disabled} className="btn-secondary w-full disabled:opacity-50">
        {isPending ? "Making the file…" : label}
      </button>
      <p className="text-xs text-dark-5 dark:text-dark-6">{help}</p>
      {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      {done && (
        <p className="text-xs text-dark dark:text-white">
          {done.rows > 0 ? `${done.fileName} saved with ${done.rows} row${done.rows === 1 ? "" : "s"}.` : "Nobody to put in this file, so nothing was saved."}
        </p>
      )}
      {done && <FilingWarnings warnings={done.warnings} title={`Left out or needs a look (${done.warnings.length})`} />}
    </div>
  );
}
