import Link from "next/link";
import { lastPageOf } from "@/lib/paging";

interface Props {
  page: number;
  pageSize: number;
  total: number;
  /** The address of a page, keeping the current filters. */
  hrefFor: (page: number) => string;
}

export function Pagination({ page, pageSize, total, hrefFor }: Readonly<Props>) {
  if (total <= pageSize) return null;
  const last = lastPageOf({ total, pageSize });
  const step = (label: string, target: number, enabled: boolean) => enabled
    ? <Link href={hrefFor(target)} scroll={false} className="btn-secondary">{label}</Link>
    : <span aria-disabled="true" className="btn-secondary pointer-events-none opacity-50">{label}</span>;

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 px-1 py-3">
      <p className="text-muted">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-2">
        {step("Previous", page - 1, page > 1)}
        <span className="text-muted">Page {page} of {last}</span>
        {step("Next", page + 1, page < last)}
      </div>
    </nav>
  );
}
