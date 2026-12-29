import { HISTORY_START, toDate, type Ctx } from "./context";
import type { FillModule } from "./fill";
import { fillAttendance } from "./time-attendance";
import { loadTimeOrgs } from "./time-data";
import { fillLeave, leaveMarks, seedPolicies, syncBalances } from "./time-leave";
import { fillProjects } from "./time-projects";
import { fillTimesheets } from "./time-timesheets";

/**
 * Attendance, leave, projects, tasks and timesheets for every company from history start to today, plus leave
 * booked into January. Paid features follow each company's plan; days and weeks already recorded are left alone.
 */
export const time: FillModule = {
  name: "time",
  run: async (ctx) => {
    const now = new Date();
    const cleared = await clearAutoAbsences(ctx);
    const idleOn = await ctx.db.organization.updateMany({ where: { plan: "PRO_MAX", idleMinutes: 0 }, data: { idleMinutes: 10 } });
    const policies = await seedPolicies(ctx);
    const orgs = await loadTimeOrgs(ctx);
    const notes: string[] = [];
    for (const [index, t] of orgs.entries()) {
      const projects = await fillProjects(ctx, t, index, now);
      const leave = await fillLeave(ctx, t, now);
      const marks = leaveMarks(t, [...t.leave, ...leave.leaves], ctx.today);
      const att = await fillAttendance(ctx, t, marks, leave.credits, now);
      const sheets = await fillTimesheets(ctx, t, projects.billable, now);
      notes.push(
        `${t.org.name} (${t.org.plan}): attendance ${att.written} [${att.byStatus}], breaks ${att.breaks}, idle ${att.idle}/${att.alerts} alerts, ` +
        `corrections ${att.corrections}, leave ${leave.written} (+${leave.approvals} approval levels), comp-offs ${leave.compOffs}, ` +
        `delegations ${leave.delegations}, projects ${projects.projects}, tasks ${projects.tasks}, timesheets ${sheets.timesheets}/${sheets.entries} entries`,
      );
    }
    const balances = await syncBalances(ctx, orgs);
    const acked = await ctx.db.user.updateMany({
      where: { idleNoticeAckAt: null, employee: { idlePeriods: { some: {} } } },
      data: { idleNoticeAckAt: toDate(HISTORY_START) },
    });
    return `automatic absences replaced ${cleared}, idle tracking turned on in ${idleOn.count} companies (${acked.count} notices acknowledged), ` +
      `policies ${policies}, balance rows recounted ${balances}\n  ${notes.join("\n  ")}`;
  },
};

/**
 * The day-end job marks everyone absent on days nobody clocked in on this database. Those rows say nothing true
 * about the demo people, so they make way for real days. Absences set by hand, or with any other note, stay.
 */
async function clearAutoAbsences(ctx: Ctx) {
  const { count } = await ctx.db.attendanceRecord.deleteMany({
    where: { id: { not: { startsWith: "demo_" } }, status: "ABSENT", notes: "No clock-in recorded", checkIn: null, date: { gte: toDate(HISTORY_START), lt: toDate(ctx.today) } },
  });
  return count;
}
