import Link from "next/link";
import { EmptyText, HrCard } from "./hr-card";

type DeptCount = { dept: string; count: number };
export type QuickLink = { label: string; href: string };

type Props = Readonly<{
  headcount: number;
  deptHeadcount: DeptCount[];
  departmentsHref: string | null;
  quickLinks: QuickLink[];
}>;

export function HrHeadcountAttrition({ headcount, deptHeadcount, departmentsHref, quickLinks }: Props) {
  const sorted = [...deptHeadcount].sort((a, b) => b.count - a.count);
  const maxCount = Math.max(...sorted.map((d) => d.count), 1);
  const unassigned = headcount - sorted.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-6">
      <HrCard title={`Headcount by Department · ${sorted.length}`} href={departmentsHref} linkLabel="Manage →" className="md:col-span-8">
        {sorted.length === 0 ? (
          <EmptyText>No departments yet.</EmptyText>
        ) : (
          <div className="space-y-2.5">
            {sorted.map((d) => (
              <div key={d.dept} className="flex items-center gap-3">
                <span className="w-28 shrink-0 truncate text-xs font-medium text-dark dark:text-white sm:w-40" title={d.dept}>{d.dept}</span>
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-primary-500" style={{ width: `${(d.count / maxCount) * 100}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right text-xs text-dark-5 dark:text-dark-6">
                  <span className="font-semibold text-dark dark:text-white">{d.count}</span>
                  {headcount > 0 && ` · ${Math.round((d.count / headcount) * 100)}%`}
                </span>
              </div>
            ))}
            {unassigned > 0 && (
              <p className="pt-1 text-xs text-dark-5 dark:text-dark-6">{unassigned} active {unassigned === 1 ? "person has" : "people have"} no department.</p>
            )}
          </div>
        )}
      </HrCard>

      <HrCard title="Quick Links" className="md:col-span-4">
        <div className="space-y-1">
          {quickLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-dark transition-colors hover:bg-gray-1 dark:text-white dark:hover:bg-dark-3/40"
            >
              {link.label}
              <span className="text-dark-5 dark:text-dark-6">→</span>
            </Link>
          ))}
        </div>
      </HrCard>
    </div>
  );
}
