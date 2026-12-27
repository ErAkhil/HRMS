import { redirect } from "next/navigation";
import { getMyLeaveBalances, getLeaveRequests, type LeaveRequestPage } from "@/lib/actions/leave";
import { getLeaveSettings, getHolidays } from "@/lib/actions/leave-settings";
import { getLeaveCalendarEvents } from "@/lib/actions/reports";
import { lastPageOf, pageParam } from "@/lib/paging";
import { LeavePageClient } from "./_components/LeavePageClient";
import { leaveListHref, leaveTabParam } from "./_components/leave-list-href";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const NO_REQUESTS: LeaveRequestPage = { items: [], total: 0, page: 1, pageSize: 25, pending: 0 };

export default async function LeavePage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const sp = await searchParams;
  const tab = leaveTabParam(sp.tab);
  const page = pageParam(sp.page);
  // Month, year and "today" in the organization's time zone, matching how the backend applies the leave rules.
  const today = await companyToday();
  const currentMonth = today.month - 1;
  const currentYear = today.year;

  // The calendar tab shows no list, but still needs the pending count for the badge.
  const list = tab === "calendar"
    ? getLeaveRequests({ scope: "mine", view: "open", pageSize: 1 })
    : getLeaveRequests({ scope: "mine", view: tab, page });

  const [balances, requests, calendarEvents, settings, holidays, nextHolidays] = await Promise.all([
    getMyLeaveBalances().catch(orElse([])),
    list.catch(orElse(NO_REQUESTS)),
    getLeaveCalendarEvents(currentMonth, currentYear).catch(orElse([])),
    getLeaveSettings().catch(orElse(null)),
    getHolidays(currentYear).catch(orElse([])),
    getHolidays(currentYear + 1).catch(orElse([])),
  ]);

  const lastPage = lastPageOf(requests);
  if (tab !== "calendar" && requests.page > lastPage) redirect(leaveListHref({ tab, page: lastPage }));

  return (
    <LeavePageClient
      tab={tab}
      balances={balances}
      requests={requests}
      calendarEvents={calendarEvents}
      calendarMonth={currentMonth}
      calendarYear={currentYear}
      policies={settings?.policies ?? []}
      holidays={[...holidays, ...nextHolidays]}
      today={today.iso}
    />
  );
}
