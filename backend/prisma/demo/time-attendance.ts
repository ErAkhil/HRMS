import type { Prisma } from "@prisma/client";
import { minutesOfDay } from "../../src/attendance/attendance-time";
import { addDays, HISTORY_START, rng, type Ctx } from "./context";
import type { TimeOrg } from "./time-data";
import { buildDay, type Habit } from "./time-attendance-day";
import type { Mark } from "./time-leave";
import { FUTURE_END, type PlannedCredit } from "./time-leave-plan";
import { employment, inChunks, minDay } from "./time-util";

/** Attendance for every person and day from history start to today (and approved leave ahead), skipping days already recorded. */
export async function fillAttendance(ctx: Ctx, t: TimeOrg, marks: Map<string, Map<string, Mark>>, credits: PlannedCredit[], now: Date) {
  const records: Prisma.AttendanceRecordCreateManyInput[] = [];
  const breaks: Prisma.BreakPeriodCreateManyInput[] = [];
  const idle: Prisma.IdlePeriodCreateManyInput[] = [];
  const alerts: Prisma.IdleAlertCreateManyInput[] = [];
  const corrections: Prisma.AttendanceCorrectionCreateManyInput[] = [];
  const offDayWork = new Map(credits.map((c) => [`${c.employeeId}|${c.date}`, c.workedMinutes]));
  const nowMin = minutesOfDay(now, t.org.timezone);
  const kinds = new Map<string, number>();
  const done = new Set((await ctx.db.attendanceRecord.findMany({
    where: { employee: { orgId: t.org.id }, id: { startsWith: "demo_att_" } }, select: { id: true },
  })).map((a) => a.id));

  for (const e of t.emps) {
    const h = rng(`habit:${e.id}`);
    const habit: Habit = { lateP: 0.03 + h.next() * 0.14, remoteP: h.chance(0.3) ? 0.08 : 0.02 };
    const span = employment(e, HISTORY_START);
    const foreign = t.foreignDays.get(e.id);
    const own = marks.get(e.id);
    const last = minDay(span.to, FUTURE_END);
    for (let day = span.from; day <= last; day = addDays(day, 1)) {
      if (foreign?.has(day)) continue;
      const mark = own?.get(day);
      if (day > ctx.today && mark?.kind !== "off") continue;
      const out = buildDay({ t, e, day, mark, today: ctx.today, now, nowMin, habit, offDayWork: offDayWork.get(`${e.id}|${day}`) });
      if (!out || done.has(out.record.id ?? "")) continue;
      const label = out.record.status ?? "PRESENT";
      kinds.set(label, (kinds.get(label) ?? 0) + 1);
      records.push(out.record);
      breaks.push(...out.breaks);
      idle.push(...out.idle);
      alerts.push(...out.alerts);
      if (out.correction) corrections.push(out.correction);
    }
  }

  const db = ctx.db;
  const written = await inChunks(records, (c) => db.attendanceRecord.createMany({ data: c, skipDuplicates: true }));
  await inChunks(breaks, (c) => db.breakPeriod.createMany({ data: c, skipDuplicates: true }));
  await inChunks(idle, (c) => db.idlePeriod.createMany({ data: c, skipDuplicates: true }));
  await inChunks(alerts, (c) => db.idleAlert.createMany({ data: c, skipDuplicates: true }));
  await inChunks(corrections, (c) => db.attendanceCorrection.createMany({ data: c, skipDuplicates: true }));
  const byStatus = [...kinds.entries()].sort().map(([k, n]) => `${k.toLowerCase()} ${n}`).join(", ");
  return { written, planned: records.length, breaks: breaks.length, idle: idle.length, alerts: alerts.length, corrections: corrections.length, byStatus };
}
