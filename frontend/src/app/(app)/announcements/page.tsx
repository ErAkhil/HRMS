import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAnnouncements } from "@/lib/actions/announcements";
import { getDepartments } from "@/lib/actions/employees";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { AnnouncementsClient } from "./_components/announcements-client";

export const metadata = { title: "Announcements" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const hrefFor = (page: number) => (page > 1 ? `/announcements?page=${page}` : "/announcements");

export default async function AnnouncementsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const role = session?.user?.role ?? "";
  const canManage = role === "HR_ADMIN" || role === "SUPER_ADMIN";
  const page = pageParam(sp.page);

  const [loaded, departments] = await Promise.all([
    getAnnouncements(page).catch(orElse(null)),
    canManage ? getDepartments().catch(orElse([])) : Promise.resolve([]),
  ]);
  const data = loaded ?? { items: [], total: 0, page: 1, pageSize: 25 };
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(hrefFor(lastPage));

  return (
    <AnnouncementsClient
      announcements={data.items}
      paging={{ page: data.page, pageSize: data.pageSize, total: data.total }}
      departments={departments}
      canManage={canManage}
      loadFailed={!loaded}
    />
  );
}
