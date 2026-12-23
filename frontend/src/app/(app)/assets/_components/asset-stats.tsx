import Link from "next/link";
import type { AssetCounts, AssetFilters } from "@/lib/actions/assets";
import { STATUS_LABEL, assetsListHref } from "./asset-options";

const CARDS = [
  { key: "AVAILABLE", color: "text-emerald-dark dark:text-emerald" },
  { key: "ASSIGNED", color: "text-primary-600 dark:text-primary-300" },
  { key: "IN_REPAIR", color: "text-amber-dark" },
  { key: "LOST", color: "text-rose-600 dark:text-rose-300" },
] as const;

/** Counts cover the whole company; each card filters the list to that status. */
export function AssetStats({ counts, filters }: Readonly<{ counts: AssetCounts; filters: AssetFilters }>) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      {CARDS.map(({ key, color }) => (
        <Link
          key={key}
          href={assetsListHref({ status: key })}
          aria-current={filters.status === key ? "true" : undefined}
          className="card-p card-hover aria-[current]:ring-2 aria-[current]:ring-primary-500"
        >
          <p className="text-muted">{STATUS_LABEL[key]}</p>
          <p className={`mt-1 text-2xl font-bold ${color}`}>{counts[key]}</p>
        </Link>
      ))}
      <Link
        href={assetsListHref({ heldByFormer: true })}
        aria-current={filters.heldByFormer ? "true" : undefined}
        className="card-p card-hover aria-[current]:ring-2 aria-[current]:ring-primary-500"
      >
        <p className="text-muted">Held by former employees</p>
        <p className={`mt-1 text-2xl font-bold ${counts.heldByFormer > 0 ? "text-rose-600 dark:text-rose-300" : "text-dark dark:text-white"}`}>{counts.heldByFormer}</p>
        <p className="mt-0.5 text-xs text-dark-5 dark:text-dark-6">{counts.heldByFormer > 0 ? "Recover these" : "Nothing to recover"}</p>
      </Link>
    </div>
  );
}
