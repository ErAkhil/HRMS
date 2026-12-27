import { getLeaveCalendarEvents } from "@/lib/actions/reports";
import { companyToday } from "@/lib/company-today";
import { LeaveCalendarClient } from "./_components/leave-calendar-client";

export const metadata = { title: "Leave Calendar" };

export default async function LeaveCalendarPage() {
  // The month in the company's time zone, not on the web server's clock.
  const { month, year, iso } = await companyToday();
  const events = await getLeaveCalendarEvents(month - 1, year);

  return <LeaveCalendarClient events={events} currentMonth={month - 1} currentYear={year} today={iso} />;
}
