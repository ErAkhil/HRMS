import type { LeaveType, PrismaClient } from "@prisma/client";
import { compOffDaysFor } from "../../src/attendance/attendance-status.logic";
import { entitlementFor } from "../../src/leave/leave-entitlement";
import { leaveDays } from "../../src/leave/leave-dates";
import { addDays, demoId, HISTORY_START, isSignInAccount, rng, weekday } from "./context";
import { NEW_COMPANIES } from "./people-data";
import type { TimeOrg } from "./time-data";
import { FUTURE_END, place, type PlannedCredit, type PlannedLeave } from "./time-leave-plan";
import { REASONS } from "./time-leave-text";
import { employment, hoursLater, maxDay, minDay, workingDays } from "./time-util";

const JAN = { from: "2027-01-01", to: "2027-01-31" };

/**
 * Sign-in accounts (isSignInAccount) in PRO and up get at least one valid comp-off credit and, most of them, leave
 * booked in January, so the pages people try first are never empty. In the companies this fill created, managers get
 * the same, so their comp-off pages are not thin. Skipped once they have both.
 */
export async function topUpOriginals(db: PrismaClient, t: TimeOrg, today: string, now: Date, plan: { leaves: PlannedLeave[]; credits: PlannedCredit[] }) {
  const leaves: PlannedLeave[] = [];
  const credits: PlannedCredit[] = [];
  if (!t.advanced || !t.policies.COMP_OFF.active) return { leaves, credits };
  const earned = await db.compOff.findMany({ where: { orgId: t.org.id, revoked: false }, select: { employeeId: true } });
  const hasCredit = new Set([...earned.map((c) => c.employeeId), ...plan.credits.filter((c) => !c.revoked).map((c) => c.employeeId)]);
  const live = [...t.leave, ...plan.leaves].filter((l) => l.status === "APPROVED" || l.status === "PENDING");

  const created = NEW_COMPANIES.some((c) => c.slug === t.org.slug);
  for (const e of t.emps) {
    if (!e.isActive || !(isSignInAccount(e.id) || (created && e.role === "MANAGER"))) continue;
    const r = rng(`topup:${e.id}`);
    const span = employment(e, HISTORY_START);
    const blocked = new Set(t.recordedDays.get(e.id));
    for (const c of plan.credits) if (c.employeeId === e.id) blocked.add(c.date);

    if (!hasCredit.has(e.id)) {
      // Recent enough that the credit is still valid today.
      const reach = t.settings.compOffValid > 0 ? Math.max(7, Math.min(56, t.settings.compOffValid - 10)) : 56;
      const from = maxDay(span.from, addDays(today, -reach));
      const saturdays = workingDays({ ...t, workDays: [6] }, from, addDays(today, -1)).filter((d) => weekday(d) === 6 && !blocked.has(d));
      const workedMinutes = Math.max(t.settings.compOffFull, r.int(490, 540));
      const days = compOffDaysFor(workedMinutes, t.settings.compOffFull, t.settings.compOffHalf);
      if (saturdays.length && days) {
        const date = r.pick(saturdays);
        credits.push({
          id: demoId("compoff", e.id, date), orgId: t.org.id, employeeId: e.id, date, days, workedMinutes,
          expiresOn: t.settings.compOffValid > 0 ? addDays(date, t.settings.compOffValid) : null, revoked: false, revokedAt: null,
        });
      }
    }

    const mine = live.filter((l) => l.employeeId === e.id);
    if (mine.some((l) => l.start <= JAN.to && l.end >= JAN.from) || !r.chance(0.85)) continue;
    const to = minDay(FUTURE_END, span.to);
    const booked = (type: LeaveType) => mine.filter((l) => l.leaveType === type && l.start.startsWith("2027")).reduce((s, l) => s + l.days, 0);
    for (const [type, n] of [["ANNUAL", r.int(1, 3)], ["CASUAL", 1]] as const) {
      const p = t.policies[type];
      if (!p.active) continue;
      const spot = place(r, t, maxDay(JAN.from, span.from), to, n, mine, blocked);
      if (!spot) continue;
      const days = leaveDays(spot.start, spot.end, false, t.workDays, t.offDays);
      const allowance = p.unlimited ? Infinity : entitlementFor(p, { year: 2027, hireDate: e.startDay, today, advanced: t.advanced }).earned;
      if (!days || booked(type) + days > allowance) continue;
      const auto = !p.requiresApproval;
      const status = auto || r.chance(0.5) ? "APPROVED" : "PENDING";
      const createdAt = new Date(now.getTime() - r.int(20, 220) * 3_600_000);
      leaves.push({
        id: demoId("leave", e.id, "jan"), employeeId: e.id, leaveType: type, start: spot.start, end: spot.end, days, halfDay: false, halfDayPeriod: null,
        status, reason: r.pick(REASONS[type]), createdAt, decidedAt: auto ? createdAt : status === "APPROVED" ? hoursLater(createdAt, r.int(2, 20), now) : null, auto,
      });
      break;
    }
  }
  return { leaves, credits };
}
