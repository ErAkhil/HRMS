import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAssets, getMyAssets, type AssetFilters, type AssetsPage } from "@/lib/actions/assets";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { AssetsAdminClient } from "./_components/assets-admin-client";
import { MyAssets } from "./_components/my-assets";
import { asCategory, asStatus, assetsListHref } from "./_components/asset-options";

export const metadata = { title: "Assets" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

const NO_COUNTS = { AVAILABLE: 0, ASSIGNED: 0, IN_REPAIR: 0, RETIRED: 0, LOST: 0, heldByFormer: 0 };
const NOTHING: AssetsPage = { items: [], total: 0, page: 1, pageSize: 25, counts: NO_COUNTS };

export default async function AssetsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const role = session?.user?.role ?? "";
  const isHr = role === "HR_ADMIN" || role === "SUPER_ADMIN";
  const hasProfile = !!session?.user?.employeeId;

  const filters: AssetFilters = {
    page: pageParam(sp.page),
    search: one(sp.search).slice(0, 100) || undefined,
    status: asStatus(one(sp.status)),
    category: asCategory(one(sp.category)),
    heldByFormer: one(sp.heldByFormer) === "true",
  };

  const [mine, loaded] = await Promise.all([
    hasProfile ? getMyAssets().catch(orElse(null)) : Promise.resolve([]),
    isHr ? getAssets(filters).catch(orElse(null)) : Promise.resolve(null),
  ]);
  const data = loaded ?? NOTHING;
  if (isHr && data.page > lastPageOf(data)) redirect(assetsListHref({ ...filters, page: lastPageOf(data) }));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isHr ? "Assets" : "My assets"}</h1>
          <p className="mt-0.5 text-muted">{isHr ? "Track company equipment and who holds it" : "Company equipment issued to you. Return it to HR when you leave."}</p>
        </div>
      </div>

      <MyAssets assets={mine ?? []} loadFailed={!mine && !isHr} compact={isHr} />

      {isHr && (
        <AssetsAdminClient
          assets={data.items}
          counts={data.counts}
          paging={{ page: data.page, pageSize: data.pageSize, total: data.total }}
          filters={filters}
          loadFailed={!loaded}
        />
      )}
    </div>
  );
}
