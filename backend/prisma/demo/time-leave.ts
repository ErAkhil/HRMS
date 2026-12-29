import { Prisma, type HalfDayPeriod, type LeaveType } from "@prisma/client";
import { addDays, demoId, rng, toDate, type Ctx } from "./context";
import type { StoredLeave, TimeOrg } from "./time-data";
import { routeLeave } from "./time-approvals";
import { topUpOriginals } from "./time-topup";
import { planLeave, type PlannedCredit, type PlannedLeave } from "./time-leave-plan";
import { APPROVE_NOTES, DELEGATION_NOTES, REJECT_NOTES } from "./time-leave-text";
import { adminUsers, hoursLater, inChunks, isApprover, isWorking, planAtLeast } from "./time-util";

type PolicyRow = Prisma.LeavePolicyCreateManyInput;

/** Company leave policies; an existing policy for a type wins over these. */
export async function seedPolicies(ctx: Ctx) {
  const rows: PolicyRow[] = ctx.orgs.flatMap((o) => {
    const pro = planAtLeast(o.plan, "PRO");
    const plus = planAtLeast(o.plan, "PRO_PLUS");
    const p = (leaveType: LeaveType, extra: Partial<PolicyRow>): PolicyRow => ({ id: demoId("policy", o.id, leaveType), orgId: o.id, leaveType, allowance: 0, ...extra });
    return [
      p("ANNUAL", { allowance: 18, prorate: pro, carryForwardMax: pro ? 6 : 0 }),
      p("SICK", { allowance: 12, accrual: plus ? "MONTHLY" : "YEARLY" }),
      p("CASUAL", { allowance: 8 }),
      p("RESTRICTED_HOLIDAY", { allowance: 2 }),
      p("COMP_OFF", { allowance: 0 }),
      p("WORK_FROM_HOME", { unlimited: true, requiresApproval: false }),
      p("UNPAID", { unlimited: true, paid: false }),
      p("OTHER", { unlimited: true }),
      p("MATERNITY", { unlimited: true }),
      p("PATERNITY", { unlimited: true }),
    ];
  });
  return inChunks(rows, (c) => ctx.db.leavePolicy.createMany({ data: c, skipDuplicates: true }));
}

export type Mark = { kind: "off" } | { kind: "remote" } | { kind: "half"; period: HalfDayPeriod } | { kind: "held" };
const strength: Record<Mark["kind"], number> = { off: 3, remote: 2, half: 2, held: 1 };

/** How each person's leave shows in attendance, the way leave-attendance.service and the day-end job record it. */
export function leaveMarks(t: TimeOrg, leaves: Pick<StoredLeave, "employeeId" | "leaveType" | "start" | "end" | "halfDay" | "halfDayPeriod" | "status">[], today: string) {
  const marks = new Map<string, Map<string, Mark>>();
  const put = (emp: string, day: string, m: Mark) => {
    const days = marks.get(emp) ?? new Map<string, Mark>();
    const cur = days.get(day);
    if (!cur || strength[m.kind] > strength[cur.kind]) days.set(day, m);
    marks.set(emp, days);
  };
  for (const l of leaves) {
    if (l.status !== "APPROVED" && l.status !== "PENDING") continue;
    for (let d = l.start; d <= l.end; d = addDays(d, 1)) {
      if (!isWorking(t, d)) continue;
      if (l.status === "PENDING") {
        if (l.leaveType !== "WORK_FROM_HOME" && !l.halfDay && d <= today) put(l.employeeId, d, { kind: "held" });
      } else if (l.leaveType === "WORK_FROM_HOME") put(l.employeeId, d, { kind: "remote" });
      else if (l.halfDay) put(l.employeeId, d, { kind: "half", period: l.halfDayPeriod ?? "FIRST" });
      else put(l.employeeId, d, { kind: "off" });
    }
  }
  return marks;
}

/** Writes new leave with its approval trail, delegations and comp-off credits; returns the plan for attendance. */
export async function fillLeave(ctx: Ctx, t: TimeOrg, now: Date) {
  const plan = planLeave(t, ctx.today, now);
  const extra = await topUpOriginals(ctx.db, t, ctx.today, now, plan);
  const leaves = [...plan.leaves, ...extra.leaves];
  const credits = [...plan.credits, ...extra.credits];
  const r = rng(`leave-org:${t.org.id}`);
  const requests: Prisma.LeaveRequestCreateManyInput[] = [];
  const approvals: Prisma.LeaveApprovalCreateManyInput[] = [];
  for (const l of leaves) {
    const e = t.byEmp.get(l.employeeId);
    if (!e) continue;
    const note = l.status === "REJECTED" ? r.pick(REJECT_NOTES) : l.auto ? "Approved automatically" : r.pick(APPROVE_NOTES);
    const routed = routeLeave(t, e, l, now, { partial: r.chance(0.5), note: l.status === "REJECTED" ? note : null });
    approvals.push(...routed.approvals);
    const cancelledAt = l.status === "CANCELLED" ? hoursLater(l.createdAt, 20, now) : null;
    requests.push({
      id: l.id, employeeId: l.employeeId, leaveType: l.leaveType, startDate: toDate(l.start), endDate: toDate(l.end), days: l.days,
      halfDay: l.halfDay, halfDayPeriod: l.halfDayPeriod, reason: l.reason, status: l.status,
      approvedBy: routed.decidedBy, approvedAt: l.status === "APPROVED" || l.status === "REJECTED" ? routed.decidedAt : null,
      decisionNote: l.status === "APPROVED" || l.status === "REJECTED" ? note : null,
      cancelledBy: cancelledAt ? e.userId : null, cancelledAt, createdAt: l.createdAt, updatedAt: routed.decidedAt ?? cancelledAt ?? l.createdAt,
    });
  }
  const written = await inChunks(requests, (c) => ctx.db.leaveRequest.createMany({ data: c, skipDuplicates: true }));
  await inChunks(approvals, (c) => ctx.db.leaveApproval.createMany({ data: c, skipDuplicates: true }));
  const compOffs = t.advanced ? await writeCredits(ctx, t, credits) : 0;
  const delegations = t.advanced ? await writeDelegations(ctx, t, leaves, now) : 0;
  return { leaves, credits, written, approvals: approvals.length, compOffs, delegations };
}

async function writeCredits(ctx: Ctx, t: TimeOrg, credits: PlannedCredit[]) {
  const revoker = adminUsers(t)[0] ?? null;
  return inChunks(credits, (c) => ctx.db.compOff.createMany({
    skipDuplicates: true,
    data: c.map((x) => ({
      id: x.id, orgId: x.orgId, employeeId: x.employeeId, date: toDate(x.date), days: x.days, workedMinutes: x.workedMinutes,
      expiresOn: x.expiresOn ? toDate(x.expiresOn) : null, revoked: x.revoked, revokedBy: x.revoked ? revoker : null, revokedAt: x.revokedAt,
    })),
  }));
}

async function writeDelegations(ctx: Ctx, t: TimeOrg, leaves: PlannedLeave[], now: Date) {
  const r = rng(`deleg:${t.org.id}`);
  const existing = await ctx.db.delegation.findMany({ where: { orgId: t.org.id, cancelledAt: null }, select: { id: true, fromUserId: true, startDate: true, endDate: true } });
  const spans = existing.map((d) => ({ id: d.id, from: d.fromUserId, start: d.startDate.toISOString().slice(0, 10), end: d.endDate.toISOString().slice(0, 10) }));
  const rows: Prisma.DelegationCreateManyInput[] = [];
  const free = (id: string, from: string, start: string, end: string) =>
    !spans.some((s) => s.id !== id && s.from === from && s.start <= end && start <= s.end);
  const standIn = (from: string) => {
    const hr = adminUsers(t, from).filter((id) => t.users.get(id)?.role === "HR_ADMIN");
    const managers = [...t.users.entries()].filter(([id, u]) => u.role === "MANAGER" && id !== from).map(([id]) => id);
    return r.pick(hr.length ? [...hr, ...managers.slice(0, 1)] : managers.length ? managers : adminUsers(t, from)) ?? null;
  };
  const add = (id: string, from: string, start: string, end: string, createdAt: Date, cancelled = false) => {
    const to = standIn(from);
    if (!to || !free(id, from, start, end)) return;
    if (!cancelled) spans.push({ id, from, start, end });
    rows.push({
      id, orgId: t.org.id, fromUserId: from, toUserId: to, startDate: toDate(start), endDate: toDate(end), note: r.pick(DELEGATION_NOTES),
      createdBy: from, createdAt, cancelledAt: cancelled ? hoursLater(createdAt, 30, now) : null, cancelledBy: cancelled ? from : null,
    });
  };
  for (const l of leaves) {
    const e = t.byEmp.get(l.employeeId);
    if (!e || !e.isActive || !isApprover(t, e.userId) || l.status !== "APPROVED" || l.halfDay || l.leaveType === "WORK_FROM_HOME" || l.days < 2) continue;
    add(demoId("deleg", l.id), e.userId, l.start, l.end, hoursLater(l.createdAt, 1, now));
  }
  const managers = [...t.users.entries()].filter(([, u]) => u.role === "MANAGER").map(([id]) => id);
  const today = ctx.today;
  if (managers.length) {
    add(demoId("deleg", t.org.id, "now"), r.pick(managers), addDays(today, -1), addDays(today, 3), new Date(now.getTime() - 30 * 3_600_000));
    add(demoId("deleg", t.org.id, "next"), r.pick(managers), addDays(today, 9), addDays(today, 13), new Date(now.getTime() - 50 * 3_600_000));
    add(demoId("deleg", t.org.id, "off"), r.pick(managers), addDays(today, 16), addDays(today, 18), new Date(now.getTime() - 80 * 3_600_000), true);
  }
  return inChunks(rows, (c) => ctx.db.delegation.createMany({ data: c, skipDuplicates: true }));
}

/** Legacy balance rows for this year and next, with used and pending recounted from every request. Safe to repeat. */
export async function syncBalances(ctx: Ctx, orgs: TimeOrg[]) {
  const years = [Number(ctx.today.slice(0, 4)), Number(ctx.today.slice(0, 4)) + 1];
  const rows: Prisma.LeaveBalanceCreateManyInput[] = orgs.flatMap((t) =>
    t.emps.filter((e) => e.isActive).flatMap((e) => years.flatMap((year) => (["ANNUAL", "SICK", "CASUAL"] as const).map((leaveType) => ({
      id: demoId("bal", e.id, leaveType, year), employeeId: e.id, leaveType, year, total: Math.round(t.policies[leaveType].allowance),
    })))));
  await inChunks(rows, (c) => ctx.db.leaveBalance.createMany({ data: c, skipDuplicates: true }));
  const orgIds = orgs.map((t) => t.org.id);
  if (!orgIds.length) return 0;
  return ctx.db.$executeRaw`
    UPDATE leave_balances b SET used = s.used, pending = s.pending, "updatedAt" = now()
    FROM (
      SELECT b2.id,
        COALESCE(ROUND(SUM(r.days) FILTER (WHERE r.status = 'APPROVED')), 0)::int AS used,
        COALESCE(ROUND(SUM(r.days) FILTER (WHERE r.status = 'PENDING')), 0)::int AS pending
      FROM leave_balances b2
      JOIN employees e ON e.id = b2."employeeId"
      LEFT JOIN leave_requests r ON r."employeeId" = b2."employeeId" AND r."leaveType" = b2."leaveType"
        AND EXTRACT(YEAR FROM r."startDate") = b2.year
      WHERE e."orgId" IN (${Prisma.join(orgIds)})
      GROUP BY b2.id
    ) s
    WHERE b.id = s.id AND (b.used <> s.used OR b.pending <> s.pending)`;
}
