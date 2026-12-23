import { redirect } from "next/navigation";
import { getMeetings, getMeetingEmployees, type MeetingPage } from "@/lib/actions/meetings";
import { lastPageOf, pageParam } from "@/lib/paging";
import { MeetingsPageClient } from "./_components/meetings-page-client";
import { meetingListHref, meetingTabParam } from "./_components/meeting-list-href";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Meetings" };

const LIVE_BANNER_SIZE = 5;

const NO_MEETINGS: MeetingPage = { items: [], total: 0, page: 1, pageSize: 25, counts: { upcoming: 0, live: 0, past: 0 } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function MeetingsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const sp = await searchParams;
  const filters = { when: meetingTabParam(sp.when), page: pageParam(sp.page) };
  const [data, live, employees] = await Promise.all([
    getMeetings(filters).catch(orElse(NO_MEETINGS)),
    getMeetings({ when: "live", pageSize: LIVE_BANNER_SIZE }).catch(orElse(NO_MEETINGS)),
    getMeetingEmployees().catch(orElse([])),
  ]);

  const lastPage = lastPageOf(data);
  if (filters.page > lastPage) redirect(meetingListHref({ ...filters, page: lastPage }));

  return (
    <MeetingsPageClient
      data={data}
      when={filters.when}
      live={live}
      employees={employees}
      openSchedule={sp.schedule === "1"}
    />
  );
}
