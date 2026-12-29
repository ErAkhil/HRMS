import type { Prisma } from "@prisma/client";
import { HISTORY_START, at, dayKey, demoId, rng, workdays, type Ctx, type Emp, type Org } from "./context";
import type { History } from "./comms-history";
import { addMinutes, addSeconds, chanceOf, clock, hasPlan, hrDesk, insertAll, ipFor, storyDays, type Tally } from "./comms-util";

/** The activity page's request log (PRO PLUS and up records it): sign-ins and every change people made. */
export async function fillActivity(ctx: Ctx, org: Org, h: History, tally: Tally) {
  if (!hasPlan(org.plan, "PRO_PLUS")) return;
  const r = rng(`comms-activity-${org.id}`);
  const now = new Date();
  const byUser = new Map(org.everyone.map((e) => [e.userId, e]));
  const byEmp = new Map(org.everyone.map((e) => [e.id, e]));
  const hr = hrDesk(org);
  const rows: Prisma.ActivityLogCreateManyInput[] = [];
  const act = (id: string, who: Emp | undefined, method: string, route: string, status: number, when: Date | null) => {
    if (!who || !when || when > now || when < at(HISTORY_START, "00:00")) return;
    rows.push({
      id: demoId("act", id), orgId: org.id, userId: who.userId, email: who.email.toLowerCase(), action: `${method} ${route}`,
      area: route.split("/")[1] || "other", status, ipAddress: ipFor(who, chanceOf(id, 0.7)), at: when,
    });
  };

  for (const e of org.employees) {
    const habit = rng(`comms-logins-${e.id}`);
    const from = dayKey(e.startDate) > HISTORY_START ? dayKey(e.startDate) : HISTORY_START;
    for (const day of workdays(org, from, ctx.today)) {
      if (!habit.chance(0.55)) continue;
      const signIn = at(day, clock(habit.int(8 * 60 + 50, 10 * 60 + 20)));
      if (habit.chance(0.04)) act(`loginfail-${e.id}-${day}`, e, "POST", "/auth/login", 401, addSeconds(signIn, -habit.int(20, 90)));
      act(`login-${e.id}-${day}`, e, "POST", "/auth/login", 201, signIn);
      if (habit.chance(0.2)) act(`logout-${e.id}-${day}`, e, "POST", "/auth/logout", 201, at(day, clock(habit.int(18 * 60, 19 * 60 + 30))));
    }
  }
  for (const a of h.attendance) {
    const e = byEmp.get(a.employeeId);
    act(`checkin-${a.id}`, e, "POST", "/attendance/check-in", 201, a.checkIn);
    if (!a.autoClockedOut) act(`checkout-${a.id}`, e, "POST", "/attendance/check-out", 201, a.checkOut);
  }
  for (const l of h.leaves) {
    act(`leave-${l.id}`, byEmp.get(l.employeeId), "POST", "/leave/requests", 201, l.createdAt);
    if (l.approvedAt && (l.status === "APPROVED" || l.status === "REJECTED")) {
      act(`leavedecide-${l.id}`, byUser.get(l.approvedBy ?? "") ?? hr[0], "PATCH", `/leave/requests/:id/${l.status === "APPROVED" ? "approve" : "reject"}`, 200, l.approvedAt);
    }
    if (l.cancelledAt) act(`leavecancel-${l.id}`, byUser.get(l.cancelledBy ?? ""), "PATCH", "/leave/requests/:id/cancel", 200, l.cancelledAt);
  }
  for (const c of h.claims) {
    act(`claim-${c.id}`, byEmp.get(c.employeeId), "POST", "/reimbursements", 201, c.createdAt);
    if (c.reviewedAt && c.status !== "PENDING") act(`claimdecide-${c.id}`, byUser.get(c.reviewedBy ?? "") ?? hr[0], "PATCH", `/reimbursements/:id/${c.status === "APPROVED" ? "approve" : "reject"}`, 200, c.reviewedAt);
  }
  for (const c of h.corrections) {
    act(`corr-${c.id}`, byEmp.get(c.employeeId), "POST", "/attendance/corrections", 201, c.createdAt);
    if (c.decidedAt && (c.status === "APPROVED" || c.status === "REJECTED")) act(`corrdecide-${c.id}`, byUser.get(c.decidedBy ?? "") ?? hr[0], "POST", `/attendance/corrections/:id/${c.status === "APPROVED" ? "approve" : "reject"}`, 201, c.decidedAt);
  }
  for (const t of h.timesheets) {
    act(`tssubmit-${t.id}`, byEmp.get(t.employeeId), "POST", "/timesheets/me/submit", 201, t.submittedAt);
    if (t.status === "APPROVED" || t.status === "REJECTED") act(`tsdecide-${t.id}`, byUser.get(t.decidedBy ?? "") ?? hr[0], "PATCH", `/timesheets/:id/${t.status === "APPROVED" ? "approve" : "reject"}`, 200, t.decidedAt);
  }
  for (const run of h.runs) act(`payroll-${run.id}`, hr[0], "POST", "/payroll/run", run.status === "FAILED" ? 500 : 201, run.createdAt);
  for (const t of h.tasksDone) act(`task-${t.id}`, byEmp.get(t.assigneeId ?? ""), "PATCH", "/tasks/:id/status", 200, t.updatedAt);
  for (const t of h.tickets) act(`ticket-${t.id}`, byEmp.get(t.raisedById), "POST", "/helpdesk/tickets", 201, t.createdAt);
  for (const c of h.ticketComments) act(`tcomment-${c.id}`, byEmp.get(c.authorId), "POST", "/helpdesk/tickets/:id/comments", 201, c.createdAt);
  for (const a of h.announcements) act(`ann-${a.id}`, byUser.get(a.authorId), "POST", "/announcements", 201, a.publishedAt);
  for (const a of h.acks) act(`ack-${a.id}`, byEmp.get(a.employeeId), "POST", "/announcements/:id/ack", 201, a.ackAt);
  for (const m of h.messages) act(`msg-${m.id}`, byUser.get(m.senderId), "POST", "/collaboration/messages", 201, m.createdAt);

  const days = storyDays(org);
  for (const e of r.some(org.staff, 4)) {
    const when = at(r.pick(days), clock(r.int(10 * 60, 17 * 60)));
    act(`denied-${e.id}`, e, "PATCH", "/employees/:id", 403, when);
    act(`badleave-${e.id}`, e, "POST", "/leave/requests", 400, addMinutes(when, 7));
  }

  tally.add("activity logs", await insertAll(rows, (data) => ctx.db.activityLog.createMany({ data, skipDuplicates: true })));
}
