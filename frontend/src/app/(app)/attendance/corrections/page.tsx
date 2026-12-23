import { requirePlan } from "@/lib/session";
import { getCorrections } from "@/lib/actions/attendance-corrections";
import { getCompOffs } from "@/lib/actions/attendance-setup";
import { CorrectionsClient } from "./_components/corrections-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Attendance Corrections | Monja HRMS" };

export default async function CorrectionsPage() {
  const user = await requirePlan("PRO");
  const approver = user.role === "MANAGER" || user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  const [mine, team, compOffs] = await Promise.all([
    getCorrections("mine"),
    approver ? getCorrections("team") : Promise.resolve([]),
    getCompOffs().catch(orElse([])),
  ]);
  return <CorrectionsClient mine={mine} team={team} compOffs={compOffs} approver={approver} />;
}
