import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { requireRole } from "@/lib/session";
import { lastPageOf, pageParam } from "@/lib/paging";
import {
  getTalentIntroduction, getTalentIntroductions, type TalentArea, type TalentFilters, type TalentStatus,
} from "@/lib/actions/careers";
import { AREA_OPTIONS, STATUS_OPTIONS } from "@/app/(marketing)/careers/_data/talent-areas";
import { talentHref } from "./_components/talent-href";
import { TalentFiltersForm } from "./_components/talent-filters";
import { TalentStatusTabs } from "./_components/talent-status-tabs";
import { TalentTable } from "./_components/talent-table";
import { TalentDetail } from "./_components/talent-detail";

export const metadata = { title: "Talent introductions | Monja HRMS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function TalentPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireRole("SUPER_ADMIN");
  const sp = await searchParams;
  const status = STATUS_OPTIONS.find((s) => s.value === one(sp.status))?.value as TalentStatus | undefined;
  const area = AREA_OPTIONS.find((a) => a.value === one(sp.area))?.value as TalentArea | undefined;
  const filters: TalentFilters = { page: pageParam(sp.page), status, area, search: one(sp.search).slice(0, 100) || undefined };
  const selectedId = one(sp.id);

  const [data, selected] = await Promise.all([
    getTalentIntroductions(filters),
    selectedId ? getTalentIntroduction(selectedId) : Promise.resolve(null),
  ]);

  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(talentHref({ ...filters, page: lastPage }));

  const all = Object.values(data.counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="page-container">
      <PageHeader
        title="Talent introductions"
        subtitle="People who introduced themselves on the public careers page. Only super admins can see this."
      />
      <TalentStatusTabs filters={filters} counts={data.counts} all={all} />
      <div className="card card-p space-y-4">
        <TalentFiltersForm filters={filters} />
        <TalentTable items={data.items} filters={filters} />
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => talentHref({ ...filters, page })} />
      </div>
      {selected && <TalentDetail key={selected.id} item={selected} closeHref={talentHref(filters)} />}
    </div>
  );
}
