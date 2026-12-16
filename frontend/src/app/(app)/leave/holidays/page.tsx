import { requireAuth } from "@/lib/session";
import { getHolidays } from "@/lib/actions/leave-settings";
import { HolidaysClient } from "./_components/holidays-client";

export const metadata = { title: "Holiday Calendar | Monja HRMS" };

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireAuth();
  const { year: raw } = await searchParams;
  const parsed = Number(raw);
  const year = Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : new Date().getFullYear();
  const holidays = await getHolidays(year);

  return <HolidaysClient year={year} holidays={holidays} canManage={user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN"} />;
}
