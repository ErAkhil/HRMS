import { PageHeader } from "@/components/ui/page-header";
import { requirePlan, requireRole } from "@/lib/session";
import { getActivity, type ActivityFilters } from "@/lib/actions/activity";
import { getOrgSettings } from "@/lib/actions/org-settings";
import { ActivityFiltersForm } from "./_components/activity-filters";
import { ActivityTable } from "./_components/activity-table";

export const metadata = { title: "Activity Log | Monja HRMS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
const dayOrNone = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export default async function ActivityPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requirePlan("PRO_PLUS");
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const sp = await searchParams;
  const outcome = one(sp.outcome);
  const page = Number(one(sp.page) ?? "1");
  const filters: ActivityFilters = {
    userId: one(sp.userId),
    area: one(sp.area),
    outcome: outcome === "ok" || outcome === "failed" ? outcome : undefined,
    from: dayOrNone(one(sp.from)),
    to: dayOrNone(one(sp.to)),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
  const [data, { timezone }] = await Promise.all([getActivity(filters), getOrgSettings()]);

  return (
    <div className="page-container">
      <PageHeader title="Activity Log" subtitle="Every change and sign-in in your organization, kept for 400 days" />
      <ActivityFiltersForm filters={filters} areas={data.areas} users={data.users} />
      <ActivityTable data={data} filters={filters} timeZone={timezone} />
    </div>
  );
}
