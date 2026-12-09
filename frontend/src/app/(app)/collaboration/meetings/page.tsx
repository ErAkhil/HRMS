import { getMeetings, getMeetingEmployees } from "@/lib/actions/meetings";
import { MeetingsPageClient } from "./_components/meetings-page-client";

export const metadata = { title: "Meetings" };

export default async function MeetingsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ schedule?: string }> }>) {
  const [{ schedule }, meetings, employees] = await Promise.all([
    searchParams,
    getMeetings().catch(() => []),
    getMeetingEmployees().catch(() => []),
  ]);

  return <MeetingsPageClient meetings={meetings} employees={employees} openSchedule={schedule === "1"} />;
}
