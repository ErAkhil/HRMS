"use client";

import { useState } from "react";
import type { ImportPreview, ImportRowInput } from "@/lib/actions/employees";

interface Props {
  rows: ImportRowInput[];
  preview: ImportPreview;
}

/** Every row with its problems; when some rows are wrong, those are shown first and on their own. */
export function ImportPreviewTable({ rows, preview }: Readonly<Props>) {
  const { summary } = preview;
  const [onlyErrors, setOnlyErrors] = useState(summary.invalid > 0);
  const shown = preview.results
    .map((result, i) => ({ result, row: rows[i] ?? {} }))
    .filter(({ result }) => !onlyErrors || !result.ok);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="badge">{summary.rows} rows</span>
        <span className="badge badge-success">{summary.valid} ready</span>
        {summary.invalid > 0 && <span className="badge badge-error">{summary.invalid} with errors</span>}
        {summary.invalid > 0 && (
          <label className="ml-auto flex items-center gap-2 text-dark-5 dark:text-dark-6">
            <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
            Only rows with errors
          </label>
        )}
      </div>
      {preview.newDepartments.length > 0 && (
        <p className="rounded-lg bg-sky-50 px-4 py-2.5 text-sm text-sky-800 dark:bg-sky-900/20 dark:text-sky-300">
          New departments will be created: {preview.newDepartments.join(", ")}
        </p>
      )}
      <div className="max-h-[28rem] overflow-auto rounded-lg border border-gray-3 dark:border-dark-3">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-gray-2 text-xs uppercase text-dark-5 dark:bg-dark-3 dark:text-dark-6">
            <tr>
              <th className="px-3 py-2">Row</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Department</th>
              <th className="px-3 py-2">Manager</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ result, row }) => (
              <tr key={result.line} className="border-t border-gray-3 align-top dark:border-dark-3">
                <td className="px-3 py-2 text-dark-5 dark:text-dark-6">{result.line}</td>
                <td className="px-3 py-2 text-dark dark:text-white">{[row.firstName, row.lastName].filter(Boolean).join(" ") || "—"}</td>
                <td className="px-3 py-2 text-dark dark:text-white">{row.email ?? "—"}</td>
                <td className="px-3 py-2">{row.role ?? "EMPLOYEE"}</td>
                <td className="px-3 py-2">{row.department ?? "—"}</td>
                <td className="px-3 py-2">{row.managerEmail ?? "—"}</td>
                <td className="px-3 py-2">
                  {result.ok ? (
                    <span className="text-emerald-700 dark:text-emerald-400">Ready</span>
                  ) : (
                    <ul className="list-disc space-y-0.5 pl-4 text-rose-700 dark:text-rose-400">
                      {result.errors.map((error) => <li key={error}>{error}</li>)}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
