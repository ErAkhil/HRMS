import Link from "next/link";
import type { TalentFilters, TalentStatus } from "@/lib/actions/careers";
import { STATUS_OPTIONS } from "@/app/(marketing)/careers/_data/talent-areas";
import { talentHref } from "./talent-href";

interface Props {
  filters: TalentFilters;
  counts: Record<TalentStatus, number>;
  all: number;
}

export function TalentStatusTabs({ filters, counts, all }: Readonly<Props>) {
  const tabs = [{ value: undefined, label: "All", count: all }, ...STATUS_OPTIONS.map((s) => ({ value: s.value, label: s.label, count: counts[s.value] ?? 0 }))];
  return (
    <nav aria-label="Status" className="flex flex-wrap gap-2">
      {tabs.map((t) => {
        const active = filters.status === t.value;
        return (
          <Link
            key={t.label}
            href={talentHref({ ...filters, status: t.value, page: 1 })}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "border-primary-600 bg-primary-600 text-white"
                : "border-gray-3 bg-white text-dark hover:border-primary-600 dark:border-dark-3 dark:bg-gray-dark dark:text-white"
            }`}
          >
            {t.label}
            <span className={`rounded-full px-1.5 text-xs ${active ? "bg-white/20" : "bg-gray-2 dark:bg-dark-3"}`}>{t.count}</span>
          </Link>
        );
      })}
    </nav>
  );
}
