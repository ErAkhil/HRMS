"use client";

import type { DocumentItem } from "@/lib/actions/documents";
import { CATEGORY_LABELS, formatDay, formatSize } from "./document-options";

interface Props {
  documents: DocumentItem[];
  emptyText: string;
  showOwner?: boolean;
  showStatus?: boolean;
  canDelete: (doc: DocumentItem) => boolean;
  canVerify?: boolean;
  busyId: string | null;
  onDelete: (doc: DocumentItem) => void;
  onVerify?: (doc: DocumentItem) => void;
}

export function DocumentTable({ documents, emptyText, showOwner, showStatus = true, canDelete, canVerify, busyId, onDelete, onVerify }: Readonly<Props>) {
  if (documents.length === 0) return <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">{emptyText}</p>;

  return (
    <div className="table-scroll">
      <table className="table-base">
        <thead>
          <tr className="thead-row">
            {showOwner && <th className="th">Employee</th>}
            <th className="th">Document</th>
            <th className="th">Category</th>
            <th className="th">Size</th>
            <th className="th">Uploaded</th>
            {showStatus && <th className="th">Status</th>}
            <th className="th text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <tr key={doc.id} className="tr-body">
              {showOwner && (
                <td className="td">
                  {doc.employee ? `${doc.employee.firstName} ${doc.employee.lastName}`.trim() : "Company"}
                  {doc.employee && <span className="block text-xs text-dark-5 dark:text-dark-6">{doc.employee.employeeCode}</span>}
                </td>
              )}
              <td className="td">
                <span className="font-medium text-dark dark:text-white">{doc.name}</span>
                <span className="block text-xs text-dark-5 dark:text-dark-6">{doc.fileName}</span>
              </td>
              <td className="td">{CATEGORY_LABELS[doc.category]}</td>
              <td className="td">{formatSize(doc.size)}</td>
              <td className="td">{formatDay(doc.createdAt)}</td>
              {showStatus && (
                <td className="td">
                  {doc.verifiedAt ? <span className="badge-success">Verified</span> : <span className="badge-warning">Not verified</span>}
                </td>
              )}
              <td className="td">
                <div className="flex justify-end gap-2">
                  {/* A plain link: the route handler adds the token and the browser saves the file. */}
                  <a href={`/api/documents/${doc.id}`} className="btn-secondary btn-sm">Download</a>
                  {canVerify && onVerify && doc.employeeId && !doc.verifiedAt && (
                    <button type="button" disabled={busyId === doc.id} onClick={() => onVerify(doc)} className="btn-primary btn-sm disabled:opacity-60">Verify</button>
                  )}
                  {canDelete(doc) && (
                    <button type="button" disabled={busyId === doc.id} onClick={() => onDelete(doc)} className="btn-danger btn-sm disabled:opacity-60">Delete</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
