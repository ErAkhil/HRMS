import Link from "next/link";
import type { HrAnniversary, HrPeople } from "@/lib/actions/dashboard";
import { EmptyText, HrCard, formatDay, initials, plural, titleCase, tone } from "./hr-card";

type Props = Readonly<{
  people: HrPeople;
  anniversaries: HrAnniversary[] | undefined;
  employeesHref: string | null;
  offboardingHref: string | null;
}>;

function profileHref(id: string, employeesHref: string | null) {
  return employeesHref ? `/employees/profile?id=${encodeURIComponent(id)}` : null;
}

function PersonName({ id, name, employeesHref }: Readonly<{ id: string; name: string; employeesHref: string | null }>) {
  const href = profileHref(id, employeesHref);
  const cls = "truncate text-xs font-semibold text-dark dark:text-white";
  return href ? <Link href={href} className={`${cls} hover:underline`}>{name}</Link> : <p className={cls}>{name}</p>;
}

export function HrPeopleSection({ people, anniversaries, employeesHref, offboardingHref }: Props) {
  const typeTotal = people.byType.reduce((sum, t) => sum + t.count, 0);
  const shownExits = people.exitsScheduled.length;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
      <HrCard title="Employment Type" href={employeesHref}>
        {people.byType.length === 0 ? (
          <EmptyText>No active employees yet.</EmptyText>
        ) : (
          <div className="space-y-2.5">
            {people.byType.map((t) => (
              <div key={t.type}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-dark dark:text-white">{titleCase(t.type)}</span>
                  <span className="text-dark-5 dark:text-dark-6">
                    {t.count} · {typeTotal > 0 ? Math.round((t.count / typeTotal) * 100) : 0}%
                  </span>
                </div>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-primary-500"
                    style={{ width: `${typeTotal > 0 ? (t.count / typeTotal) * 100 : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </HrCard>

      <HrCard title={`Scheduled Exits · ${people.exitsScheduledTotal}`} href={offboardingHref}>
        {shownExits === 0 ? (
          <EmptyText>No exits scheduled.</EmptyText>
        ) : (
          <div className="space-y-3">
            {people.exitsScheduled.map((exit) => (
              <div key={exit.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <PersonName id={exit.id} name={exit.name} employeesHref={employeesHref} />
                  <p className="text-[11px] text-dark-5 dark:text-dark-6">{exit.department ?? "No department"}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.rose}`}>
                  Leaves {formatDay(exit.endDate)}
                </span>
              </div>
            ))}
            {people.exitsScheduledTotal > shownExits && (
              <p className="text-xs text-dark-5 dark:text-dark-6">
                Showing the next {shownExits} of {people.exitsScheduledTotal}.
              </p>
            )}
          </div>
        )}
      </HrCard>

      {anniversaries && (
        <HrCard title="Work Anniversaries" aside={<span className="ml-auto text-xs text-dark-5 dark:text-dark-6">Next 30 days</span>}>
          {anniversaries.length === 0 ? (
            <EmptyText>No work anniversaries in the next 30 days.</EmptyText>
          ) : (
            <div className="space-y-3">
              {anniversaries.map((a) => (
                <div key={`${a.id}-${a.date}`} className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">
                    {initials(a.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <PersonName id={a.id} name={a.name} employeesHref={employeesHref} />
                    <p className="text-[11px] text-dark-5 dark:text-dark-6">{plural(a.years, "year")}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.emerald}`}>{formatDay(a.date)}</span>
                </div>
              ))}
            </div>
          )}
        </HrCard>
      )}
    </div>
  );
}
