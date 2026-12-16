import { getMyLeaveBalances, getLeaveRequests } from "@/lib/actions/leave";
import { getLeaveSettings, getHolidays } from "@/lib/actions/leave-settings";
import { getOrgSettings } from "@/lib/actions/org-settings";
import { getLeaveCalendarEvents } from "@/lib/actions/reports";
import { LeavePageClient } from "./_components/LeavePageClient";

export default async function LeavePage() {
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const [balances, requests, calendarEvents, settings, holidays, org] = await Promise.all([
    getMyLeaveBalances().catch(() => []),
    getLeaveRequests(undefined, "mine").catch(() => []),
    getLeaveCalendarEvents(currentMonth, currentYear).catch(() => []),
    getLeaveSettings().catch(() => null),
    getHolidays(currentYear).catch(() => []),
    getOrgSettings().catch(() => null),
  ]);
  // "Today" in the organization's time zone, matching how the backend applies the leave rules.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: org?.timezone ?? "UTC" }).format(now);

  return (
    <LeavePageClient
      balances={balances}
      requests={requests}
      calendarEvents={calendarEvents}
      calendarMonth={currentMonth}
      calendarYear={currentYear}
      policies={settings?.policies ?? []}
      holidays={holidays}
      today={today}
    />
  );
}
