import { HISTORY_START, addDays, toDate, type Ctx, type Org } from "./context";

const since = toDate(HISTORY_START);

/** What the other modules (and this one) stored for a company, so the logs tell the same story as the data. */
export async function loadHistory(ctx: Ctx, org: Org) {
  const db = ctx.db;
  const mine = { employee: { orgId: org.id } };
  const [leaves, claims, runs, revisions, corrections, timesheets, leavers, attendance, tasksDone, tickets, ticketComments, acks, messages, announcements] = await Promise.all([
    db.leaveRequest.findMany({
      where: { ...mine, createdAt: { gte: since } },
      select: { id: true, employeeId: true, leaveType: true, startDate: true, endDate: true, days: true, status: true, approvedBy: true, approvedAt: true, cancelledBy: true, cancelledAt: true, createdAt: true },
    }),
    db.claim.findMany({ where: { ...mine, createdAt: { gte: since } }, select: { id: true, employeeId: true, amount: true, status: true, reviewedBy: true, reviewedAt: true, createdAt: true } }),
    db.payrollRun.findMany({ where: { orgId: org.id, createdAt: { gte: since } }, select: { id: true, month: true, year: true, status: true, processedAt: true, createdAt: true, _count: { select: { payslips: true } } } }),
    db.salaryRevision.findMany({ where: { orgId: org.id }, orderBy: [{ employeeId: "asc" }, { effectiveFrom: "asc" }], select: { id: true, employeeId: true, annualSalary: true, effectiveFrom: true, changedById: true, createdAt: true } }),
    db.attendanceCorrection.findMany({ where: { orgId: org.id, createdAt: { gte: since } }, select: { id: true, employeeId: true, date: true, checkIn: true, checkOut: true, status: true, decidedBy: true, decidedAt: true, createdAt: true } }),
    db.timesheet.findMany({ where: { orgId: org.id, decidedAt: { gte: since } }, select: { id: true, employeeId: true, weekStart: true, status: true, decidedBy: true, decidedAt: true, submittedAt: true } }),
    db.employee.findMany({ where: { orgId: org.id, isActive: false, endDate: { gte: since } }, select: { id: true, firstName: true, lastName: true, endDate: true, exitReason: true } }),
    db.attendanceRecord.findMany({
      where: { ...mine, date: { gte: toDate(addDays(ctx.today, -30)) }, checkIn: { not: null } },
      select: { id: true, employeeId: true, date: true, checkIn: true, checkOut: true, autoClockedOut: true },
    }),
    db.task.findMany({ where: { orgId: org.id, status: "DONE", updatedAt: { gte: since } }, select: { id: true, assigneeId: true, updatedAt: true } }),
    db.ticket.findMany({ where: { orgId: org.id, createdAt: { gte: since } }, select: { id: true, raisedById: true, createdAt: true } }),
    db.ticketComment.findMany({ where: { ticket: { orgId: org.id }, createdAt: { gte: since } }, select: { id: true, authorId: true, createdAt: true } }),
    db.announcementAck.findMany({ where: { announcement: { orgId: org.id }, ackAt: { gte: since } }, select: { id: true, employeeId: true, ackAt: true } }),
    db.message.findMany({ where: { channel: { orgId: org.id }, createdAt: { gte: since } }, select: { id: true, senderId: true, createdAt: true } }),
    db.announcement.findMany({ where: { orgId: org.id, publishedAt: { gte: since } }, select: { id: true, authorId: true, publishedAt: true } }),
  ]);

  const revised = revisions.map((rev, i) => {
    const prev = revisions[i - 1];
    return { ...rev, annualSalary: Number(rev.annualSalary), before: prev && prev.employeeId === rev.employeeId ? Number(prev.annualSalary) : null };
  }).filter((rev) => rev.before !== null && rev.createdAt >= since);

  return {
    leaves: leaves.map((l) => ({ ...l, days: Number(l.days) })),
    claims: claims.map((c) => ({ ...c, amount: Number(c.amount) })),
    runs, revisions: revised, corrections, timesheets, leavers, attendance, tasksDone, tickets, ticketComments, acks, messages, announcements,
  };
}

export type History = Awaited<ReturnType<typeof loadHistory>>;
