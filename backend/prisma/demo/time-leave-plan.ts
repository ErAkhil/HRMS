import type { HalfDayPeriod, LeaveStatus, LeaveType } from "@prisma/client";
import { compOffDaysFor } from "../../src/attendance/attendance-status.logic";
import { entitlementFor } from "../../src/leave/leave-entitlement";
import { leaveDays } from "../../src/leave/leave-dates";
import { addDays, at, demoId, HISTORY_START, rng, weekday } from "./context";
import type { TimeEmp, TimeOrg } from "./time-data";
import { REASONS } from "./time-leave-text";
import { employment, hoursLater, maxDay, minDay, workingDays } from "./time-util";

/** Upcoming leave reaches into January, so calendars and approval queues have something ahead. */
export const FUTURE_END = "2027-01-29";

export type PlannedLeave = {
  id: string; employeeId: string; leaveType: LeaveType; start: string; end: string; days: number; halfDay: boolean;
  halfDayPeriod: HalfDayPeriod | null; status: LeaveStatus; reason: string; createdAt: Date; decidedAt: Date | null; auto: boolean;
};
export type PlannedCredit = {
  id: string; orgId: string; employeeId: string; date: string; days: number; workedMinutes: number; expiresOn: string | null;
  revoked: boolean; revokedAt: Date | null;
};

type Wish = { type: LeaveType; n: number; half?: boolean; when: "past" | "future"; status: LeaveStatus; from?: string; to?: string };
type Rand = ReturnType<typeof rng>;

function wishesFor(r: Rand, t: TimeOrg, e: TimeEmp, index: number, today: string): Wish[] {
  const w: Wish[] = [];
  if (r.chance(0.75)) w.push({ type: r.pick(["ANNUAL", "ANNUAL", "CASUAL"] as const), n: r.int(1, 3), when: "past", status: r.chance(0.88) ? "APPROVED" : "REJECTED" });
  if (r.chance(0.45)) w.push({ type: "SICK", n: r.int(1, 2), when: "past", status: "APPROVED" });
  if (r.chance(0.3)) w.push({ type: "CASUAL", n: 1, half: true, when: "past", status: "APPROVED" });
  if (r.chance(0.35)) w.push({ type: "WORK_FROM_HOME", n: r.int(1, 2), when: "past", status: "APPROVED" });
  if (r.chance(0.12)) w.push({ type: "ANNUAL", n: r.int(1, 2), when: "past", status: "CANCELLED" });
  if (r.chance(0.38)) w.push({ type: "ANNUAL", n: r.int(1, 5), when: "future", status: "PENDING" });
  if (r.chance(0.15)) w.push({ type: "CASUAL", n: 1, half: true, when: "future", status: "PENDING" });
  if (r.chance(0.25)) w.push({ type: r.pick(["ANNUAL", "CASUAL"] as const), n: r.int(1, 3), when: "future", status: "APPROVED" });
  if (r.chance(0.08)) w.push({ type: "ANNUAL", n: r.int(2, 4), when: "future", status: "REJECTED" });
  if (r.chance(0.06)) w.push({ type: "CASUAL", n: 1, when: "future", status: "CANCELLED" });
  if (r.chance(0.12)) w.push({ type: "WORK_FROM_HOME", n: 1, when: "future", status: "APPROVED" });
  const optional = [...t.optionalDays].sort();
  if (optional.length && r.chance(0.3)) {
    const day = r.pick(optional);
    w.push({ type: "RESTRICTED_HOLIDAY", n: 1, when: day < today ? "past" : "future", status: day < today ? "APPROVED" : "PENDING", from: day, to: day });
  }
  // One longer absence of each rarer kind per company, so every leave type shows up somewhere.
  if (e.role === "EMPLOYEE" && index % 11 === 3) w.push({ type: "UNPAID", n: r.int(2, 3), when: "past", status: "APPROVED" });
  if (e.role === "EMPLOYEE" && index % 13 === 5) w.push({ type: "OTHER", n: 2, when: "past", status: "APPROVED" });
  return w;
}

export function place(r: Rand, t: TimeOrg, from: string, to: string, n: number, taken: { start: string; end: string }[], blocked: Set<string>) {
  const days = workingDays(t, from, to);
  for (let tries = 0; tries < 14 && days.length; tries++) {
    const i = r.int(0, days.length - 1);
    if (i + n - 1 >= days.length) continue;
    const start = days[i];
    const end = days[i + n - 1];
    if (start.slice(0, 4) !== end.slice(0, 4)) continue;
    let clash = taken.some((x) => x.start <= end && start <= x.end);
    for (let d = start; !clash && d <= end; d = addDays(d, 1)) clash = blocked.has(d);
    if (!clash) return { start, end };
  }
  return null;
}

/** Leave and comp-off credits for people this script hasn't given leave yet; people with demo leave keep what they have. */
export function planLeave(t: TimeOrg, today: string, now: Date) {
  const leaves: PlannedLeave[] = [];
  const credits: PlannedCredit[] = [];
  const hasDemo = new Set(t.leave.filter((l) => l.demo).map((l) => l.employeeId));
  t.emps.forEach((e, index) => {
    if (hasDemo.has(e.id)) return;
    const r = rng(`leave:${e.id}`);
    const span = employment(e, HISTORY_START);
    const blocked = new Set(t.recordedDays.get(e.id));
    const taken = t.leave.filter((l) => l.employeeId === e.id && l.status !== "REJECTED" && l.status !== "CANCELLED").map((l) => ({ start: l.start, end: l.end }));
    const booked = new Map<string, number>();
    const allowance = (type: LeaveType, year: number) => {
      const p = t.policies[type];
      if (p.unlimited) return Infinity;
      const ent = entitlementFor(p, { year, hireDate: e.startDay, today, advanced: t.advanced });
      return year > Number(today.slice(0, 4)) ? ent.earned : ent.full;
    };
    const windows = {
      past: { from: span.from, to: minDay(addDays(today, -1), span.to) },
      future: { from: maxDay(today, span.from), to: minDay(FUTURE_END, span.to) },
    };

    const extra: Wish[] = [];
    if (t.advanced && t.policies.COMP_OFF.active && r.chance(0.16)) {
      const saturdays = workingDays({ ...t, workDays: [6] }, windows.past.from, windows.past.to).filter((d) => weekday(d) === 6 && !blocked.has(d));
      if (saturdays.length) {
        const date = r.pick(saturdays);
        const workedMinutes = r.int(250, 520);
        const days = compOffDaysFor(workedMinutes, t.settings.compOffFull, t.settings.compOffHalf);
        if (days) {
          const revoked = r.chance(0.1);
          credits.push({
            id: demoId("compoff", e.id, date), orgId: t.org.id, employeeId: e.id, date, days, workedMinutes,
            expiresOn: t.settings.compOffValid > 0 ? addDays(date, t.settings.compOffValid) : null,
            revoked, revokedAt: revoked ? hoursLater(at(addDays(date, 3), "11:00"), 0, now) : null,
          });
          blocked.add(date);
          if (!revoked && r.chance(0.65)) {
            const until = minDay(credits[credits.length - 1].expiresOn ?? FUTURE_END, minDay(FUTURE_END, span.to));
            const future = r.chance(0.4);
            const from = future ? windows.future.from : addDays(date, 2);
            const to = future ? until : minDay(until, windows.past.to);
            extra.push({ type: "COMP_OFF", n: 1, half: days === 0.5, when: future ? "future" : "past", status: future && r.chance(0.6) ? "PENDING" : "APPROVED", from, to });
          }
        }
      }
    }

    const wishes = [...wishesFor(r, t, e, index, today), ...extra];
    wishes.forEach((wish, i) => {
      const p = t.policies[wish.type];
      if (!p.active) return;
      const win = windows[wish.when];
      const spot = place(r, t, wish.from ?? win.from, wish.to ?? win.to, wish.half ? 1 : wish.n, taken, blocked);
      if (!spot) return;
      const days = wish.type === "RESTRICTED_HOLIDAY" ? 1 : leaveDays(spot.start, spot.end, !!wish.half, t.workDays, t.offDays);
      if (!days) return;
      const live = wish.status === "APPROVED" || wish.status === "PENDING";
      const key = `${wish.type}:${spot.start.slice(0, 4)}`;
      if (live && wish.type !== "COMP_OFF" && (booked.get(key) ?? 0) + days > allowance(wish.type, Number(spot.start.slice(0, 4)))) return;
      const auto = !p.requiresApproval && wish.status !== "CANCELLED";
      const status: LeaveStatus = auto ? "APPROVED" : wish.status;
      if (status === "APPROVED" || status === "PENDING") {
        booked.set(key, (booked.get(key) ?? 0) + days);
        taken.push(spot);
      }
      const createdAt = createdFor(r, wish, spot.start, now);
      leaves.push({
        id: demoId("leave", e.id, i), employeeId: e.id, leaveType: wish.type, start: spot.start, end: spot.end, days, halfDay: !!wish.half,
        halfDayPeriod: wish.half ? r.pick(["FIRST", "SECOND"] as const) : null, status, reason: r.pick(REASONS[wish.type]), createdAt,
        decidedAt: status === "PENDING" ? null : auto ? createdAt : hoursLater(createdAt, r.int(2, 26), now), auto,
      });
    });
  });
  return { leaves, credits };
}

function createdFor(r: Rand, wish: Wish, start: string, now: Date) {
  if (wish.type === "SICK") return hoursLater(at(start, "08:15"), r.int(0, 2), now);
  if (wish.type === "WORK_FROM_HOME") return hoursLater(at(addDays(start, -1), "19:30"), r.int(0, 3), now);
  if (wish.when === "future" && wish.status === "PENDING") return new Date(now.getTime() - r.int(4, 140) * 3_600_000);
  const planned = at(addDays(start, -r.int(3, 14)), "10:30");
  return planned > now ? new Date(now.getTime() - r.int(24, 200) * 3_600_000) : planned;
}
