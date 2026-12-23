import Link from "next/link";
import type { IssuedLetterItem } from "@/lib/actions/documents";
import { KIND_LABELS, formatDay } from "./document-options";

interface Props {
  letters: IssuedLetterItem[];
  emptyText: string;
  showEmployee?: boolean;
}

export function LetterList({ letters, emptyText, showEmployee }: Readonly<Props>) {
  if (letters.length === 0) return <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">{emptyText}</p>;
  return (
    <div className="table-scroll">
      <table className="table-base">
        <thead>
          <tr className="thead-row">
            {showEmployee && <th className="th">Employee</th>}
            <th className="th">Letter</th>
            <th className="th">Type</th>
            <th className="th">Issued</th>
            <th className="th text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {letters.map((letter) => (
            <tr key={letter.id} className="tr-body">
              {showEmployee && (
                <td className="td">
                  {`${letter.employee.firstName} ${letter.employee.lastName}`.trim()}
                  <span className="block text-xs text-dark-5 dark:text-dark-6">{letter.employee.employeeCode}</span>
                </td>
              )}
              <td className="td font-medium text-dark dark:text-white">{letter.title}</td>
              <td className="td">{KIND_LABELS[letter.kind]}</td>
              <td className="td">{formatDay(letter.issuedAt)}</td>
              <td className="td text-right">
                <Link href={`/documents/letter/${letter.id}`} className="btn-secondary btn-sm">View / print</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
