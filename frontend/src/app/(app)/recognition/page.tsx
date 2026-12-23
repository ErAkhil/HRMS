import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getKudosFeed, getLeaderboard } from "@/lib/actions/recognition";
import { lastPageOf, pageParam } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { RecognitionClient } from "./_components/recognition-client";
import { isMonth, recognitionHref } from "./_components/badges";

export const metadata = { title: "Recognition" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function RecognitionPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const page = pageParam(sp.page);
  const month = typeof sp.month === "string" && isMonth(sp.month) ? sp.month : undefined;

  const [feed, leaderboard] = await Promise.all([
    getKudosFeed(page).catch(orElse(null)),
    getLeaderboard(month).catch(orElse(null)),
  ]);
  const data = feed ?? { items: [], total: 0, page: 1, pageSize: 25 };
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(recognitionHref({ page: lastPage, month }));

  return (
    <RecognitionClient
      kudos={data.items}
      paging={{ page: data.page, pageSize: data.pageSize, total: data.total }}
      leaderboard={leaderboard}
      month={month}
      myEmployeeId={session?.user?.employeeId ?? null}
      loadFailed={!feed}
    />
  );
}
