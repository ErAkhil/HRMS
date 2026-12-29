import type { Prisma, TimesheetStatus } from "@prisma/client";
import { mondayOf, OPEN_PROJECTS } from "../../src/timesheets/timesheets.logic";
import { addDays, dayKey, demoId, HISTORY_START, rng, toDate, type Ctx } from "./context";
import type { TimeOrg } from "./time-data";
import { firstApprover, hoursLater, inChunks, pastInstant } from "./time-util";

const NOTES = ["Code review", "Client call", "Bug fixes", "Sprint planning", "Documentation", "Testing", null, null, null, null];
const REJECT_NOTES = ["Please split the hours by task.", "Friday looks high, please check the hours.", "Log the client workshop under the right project."];

function statusFor(r: ReturnType<typeof rng>, week: string, current: string): TimesheetStatus | null {
  const x = r.next();
  if (week === current) return x < 0.3 ? null : "DRAFT";
  if (week === addDays(current, -7)) return x < 0.55 ? "SUBMITTED" : x < 0.85 ? "APPROVED" : x < 0.9 ? "REJECTED" : "DRAFT";
  return x < 0.88 ? "APPROVED" : x < 0.92 ? "REJECTED" : x < 0.97 ? "SUBMITTED" : null;
}

/** Weekly timesheets (PRO and up) built from the hours people actually clocked, logged against their own tasks. */
export async function fillTimesheets(ctx: Ctx, t: TimeOrg, billable: Map<string, boolean>, now: Date) {
  if (!t.advanced) return { timesheets: 0, entries: 0 };
  const orgId = t.org.id;
  const [records, tasks, projects, existing] = await Promise.all([
    ctx.db.attendanceRecord.findMany({
      where: { employee: { orgId }, date: { gte: toDate(HISTORY_START), lt: toDate(ctx.today) }, checkOut: { not: null }, status: { notIn: ["ON_LEAVE", "ABSENT"] } },
      select: { employeeId: true, date: true, hoursWorked: true, autoClockedOut: true },
    }),
    ctx.db.task.findMany({ where: { orgId, assigneeId: { not: null } }, select: { id: true, projectId: true, assigneeId: true, status: true, createdAt: true, updatedAt: true } }),
    ctx.db.project.findMany({ where: { orgId }, select: { id: true, status: true } }),
    ctx.db.timesheet.findMany({ where: { orgId }, select: { employeeId: true, weekStart: true } }),
  ]);
  const open = new Set(projects.filter((p) => OPEN_PROJECTS.includes(p.status)).map((p) => p.id));
  const internal = projects.find((p) => p.id === demoId("project", orgId, "internal"))?.id ?? null;
  const have = new Set(existing.map((s) => `${s.employeeId}|${dayKey(s.weekStart)}`));
  const byEmp = new Map<string, typeof records>();
  for (const rec of records) byEmp.set(rec.employeeId, [...(byEmp.get(rec.employeeId) ?? []), rec]);
  const current = mondayOf(ctx.today);

  const sheets: Prisma.TimesheetCreateManyInput[] = [];
  const entries: Prisma.TimesheetEntryCreateManyInput[] = [];
  for (const e of t.emps) {
    const mine = tasks.filter((x) => x.assigneeId === e.id);
    const weeks = new Map<string, typeof records>();
    for (const rec of byEmp.get(e.id) ?? []) {
      const w = mondayOf(dayKey(rec.date));
      weeks.set(w, [...(weeks.get(w) ?? []), rec]);
    }
    const decider = firstApprover(t, e);
    for (const [week, days] of weeks) {
      if (have.has(`${e.id}|${week}`)) continue;
      const r = rng(`ts:${e.id}:${week}`);
      let status = statusFor(r, week, current);
      if (!status) continue;
      if ((status === "APPROVED" || status === "REJECTED") && !decider) status = "SUBMITTED";
      const id = demoId("ts", e.id, week);
      for (const rec of days) {
        const day = dayKey(rec.date);
        let left = rec.autoClockedOut ? 480 : Math.min(720, Math.round((Number(rec.hoursWorked ?? 0) * 60) / 15) * 15);
        if (left < 30) continue;
        const start = toDate(day).getTime();
        const usable = mine.filter((x) => x.createdAt.getTime() < start + 86_400_000 && (x.status !== "DONE" || x.updatedAt.getTime() >= start)
          && (!x.projectId || open.has(x.projectId) || x.status === "DONE"));
        const lines: { projectId: string | null; taskId: string | null; minutes: number; billable: boolean; note: string | null }[] = [];
        if (internal && left >= 180 && r.chance(0.12)) {
          const m = r.pick([30, 45, 60]);
          lines.push({ projectId: internal, taskId: null, minutes: m, billable: false, note: "Team meetings" });
          left -= m;
        }
        const ranked = r.some(usable, 2);
        if (!ranked.length) lines.push({ projectId: internal, taskId: null, minutes: left, billable: false, note: "Internal work" });
        else {
          const split = ranked.length > 1 && left >= 240 && r.chance(0.5) ? Math.round((left * r.int(55, 75)) / 100 / 15) * 15 : left;
          ranked.forEach((x, k) => {
            const minutes = k === 0 ? split : left - split;
            if (minutes > 0) lines.push({ projectId: x.projectId, taskId: x.id, minutes, billable: x.projectId ? billable.get(x.projectId) ?? true : false, note: r.pick(NOTES) });
          });
        }
        lines.forEach((l, k) => entries.push({ id: demoId("tse", e.id, day, k), timesheetId: id, date: toDate(day), ...l }));
      }
      const submittedAt = status === "DRAFT" ? null : pastInstant(r.chance(0.6) ? addDays(week, 4) : addDays(week, 7), r.chance(0.6) ? "18:10" : "10:20", now);
      const decided = status === "APPROVED" || status === "REJECTED";
      const decidedAt = decided && submittedAt ? hoursLater(submittedAt, r.int(5, 60), now) : null;
      const createdAt = pastInstant(week, "10:00", now);
      sheets.push({
        id, orgId, employeeId: e.id, weekStart: toDate(week), status, submittedAt, decidedBy: decided ? decider : null, decidedAt,
        decisionNote: status === "REJECTED" ? r.pick(REJECT_NOTES) : null, createdAt, updatedAt: decidedAt ?? submittedAt ?? createdAt,
      });
    }
  }
  const withEntries = new Set(entries.map((x) => x.timesheetId));
  const kept = sheets.filter((s) => s.id && withEntries.has(s.id));
  const n = await inChunks(kept, (c) => ctx.db.timesheet.createMany({ data: c, skipDuplicates: true }));
  const m = await inChunks(entries, (c) => ctx.db.timesheetEntry.createMany({ data: c, skipDuplicates: true }));
  return { timesheets: n, entries: m };
}
