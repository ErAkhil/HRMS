import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getOpenSurveys, getSurveys } from "@/lib/actions/recognition";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { SurveysClient } from "./_components/surveys-client";

export const metadata = { title: "Pulse surveys" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const hrefFor = (page: number) => (page > 1 ? `/surveys?page=${page}` : "/surveys");

export default async function SurveysPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const role = session?.user?.role ?? "";
  const canManage = role === "HR_ADMIN" || role === "SUPER_ADMIN";
  const page = pageParam(sp.page);

  const [open, surveys] = await Promise.all([
    getOpenSurveys().catch(orElse(null)),
    canManage ? getSurveys(page).catch(orElse(null)) : Promise.resolve(null),
  ]);
  if (surveys) {
    const lastPage = lastPageOf(surveys);
    if (surveys.page > lastPage) redirect(hrefFor(lastPage));
  }

  return (
    <SurveysClient
      open={open}
      surveys={surveys}
      canManage={canManage}
      hasProfile={!!session?.user?.employeeId}
    />
  );
}
