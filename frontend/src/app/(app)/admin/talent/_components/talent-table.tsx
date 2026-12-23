import Link from "next/link";
import type { TalentFilters, TalentIntroduction } from "@/lib/actions/careers";
import { STATUS_OPTIONS, areaLabel } from "@/app/(marketing)/careers/_data/talent-areas";
import { talentHref } from "./talent-href";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function StatusBadge({ status }: Readonly<{ status: string }>) {
  const opt = STATUS_OPTIONS.find((s) => s.value === status);
  return <span className={`badge ${opt?.badge ?? "badge-gray"}`}>{opt?.label ?? status}</span>;
}

export function TalentTable({ items, filters }: Readonly<{ items: TalentIntroduction[]; filters: TalentFilters }>) {
  if (items.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="font-medium text-dark dark:text-white">No introductions here yet</p>
        <p className="text-muted mt-1">
          {filters.search || filters.area || filters.status
            ? "Try clearing the filters."
            : "When someone uses “Introduce yourself” on the careers page, they appear here."}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-3 text-xs uppercase text-dark-5 dark:border-dark-3 dark:text-dark-6">
          <tr>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Area / role</th>
            <th className="px-3 py-2 font-medium">Experience</th>
            <th className="px-3 py-2 font-medium">Location</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Received</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id} className="border-b border-gray-3 last:border-0 hover:bg-gray-1 dark:border-dark-3 dark:hover:bg-dark-2">
              <td className="px-3 py-3">
                <Link href={talentHref(filters, t.id)} scroll={false} className="font-medium text-dark hover:text-primary-600 dark:text-white">
                  {t.name}
                </Link>
                <p className="text-muted">{t.email}</p>
              </td>
              <td className="px-3 py-3">
                <p className="text-dark dark:text-white">{areaLabel(t.area)}</p>
                {t.roleTitle && <p className="text-muted">{t.roleTitle}</p>}
              </td>
              <td className="px-3 py-3 text-dark dark:text-white">{t.experienceYears === null ? "—" : `${t.experienceYears} yrs`}</td>
              <td className="px-3 py-3 text-dark dark:text-white">{t.location ?? "—"}</td>
              <td className="px-3 py-3"><StatusBadge status={t.status} /></td>
              <td className="px-3 py-3 text-dark-5 dark:text-dark-6">{dateFmt.format(new Date(t.createdAt))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
