import type { EmailStatus, Prisma } from "@prisma/client";
import { salaryChangeDetails } from "../../src/employees/employee-edit.logic";
import { HISTORY_START, addDays, at, dayKey, demoId, rng, type Ctx, type Emp, type Org } from "./context";
import type { History } from "./comms-history";
import { addMinutes, chanceOf, hrDesk, insertAll, ipFor, type Rng, type Tally } from "./comms-util";

const FAILURES = ["Greeting never received", "Connection timeout", "550 5.1.1 Mailbox unavailable"];

function people(org: Org) {
  const byUser = new Map(org.everyone.map((e) => [e.userId, e]));
  const byEmp = new Map(org.everyone.map((e) => [e.id, e]));
  const hr = hrDesk(org);
  const actor = (id: string | null | undefined) => (id ? byUser.get(id) ?? byEmp.get(id) : undefined) ?? hr[0];
  const managerOf = (e: Emp) => (e.managerId ? byEmp.get(e.managerId) : undefined);
  return { byEmp, hr, actor, managerOf };
}

/** Audit trail entries written the way the services write them, for what the data shows happened. */
export async function fillAudit(ctx: Ctx, org: Org, h: History, tally: Tally) {
  const r = rng(`comms-audit-${org.id}`);
  const now = new Date();
  const { byEmp, hr, actor } = people(org);
  const rows: Prisma.AuditLogCreateManyInput[] = [];
  const log = (id: string, who: Emp, action: string, resource: string, details: string | null, when: Date, severity = "Info") => {
    if (when > now || when < at(HISTORY_START, "00:00")) return;
    rows.push({ id: demoId("audit", id), orgId: org.id, userId: who.userId, userEmail: who.email.toLowerCase(), action, resource, details, ipAddress: ipFor(who, chanceOf(id, 0.8)), severity, createdAt: when });
  };

  for (const rev of h.revisions) {
    const e = byEmp.get(rev.employeeId);
    const details = e && rev.before !== null ? salaryChangeDetails(rev.before, rev.annualSalary, dayKey(rev.effectiveFrom)) : null;
    if (e && details) log(rev.id, actor(rev.changedById), "employee.salary_changed", `Employee: ${e.name}`, details, rev.createdAt);
  }
  for (const c of h.claims) {
    if ((c.status !== "APPROVED" && c.status !== "REJECTED") || !c.reviewedAt) continue;
    const verb = c.status === "APPROVED" ? "Approved" : "Rejected";
    log(c.id, actor(c.reviewedBy), `claim.${verb.toLowerCase()}`, `Claim ${c.id}`, `${verb} claim amount ${c.amount.toFixed(2)}`, c.reviewedAt);
  }
  for (const t of h.timesheets) {
    const e = byEmp.get(t.employeeId);
    if (!e || !t.decidedAt || (t.status !== "APPROVED" && t.status !== "REJECTED")) continue;
    const verb = t.status === "APPROVED" ? "Approved" : "Rejected";
    log(t.id, actor(t.decidedBy), `timesheet.${verb.toLowerCase()}`, `Timesheet ${t.id}`, `${verb} ${e.name}'s week of ${dayKey(t.weekStart)}`, t.decidedAt);
  }
  for (const run of h.runs) {
    const month = `${run.year}-${String(run.month).padStart(2, "0")}`;
    if (run.processedAt) log(`export-${run.id}`, hr[0], "attendance.payroll_exported", "Payroll export", `${month} · ${run._count.payslips} employee(s)`, addMinutes(run.processedAt, -90));
  }
  for (const e of h.leavers) {
    const who = org.everyone.find((p) => p.id === e.id);
    if (!who || !e.endDate) continue;
    const last = dayKey(e.endDate);
    log(`offboard-${e.id}`, hr[0], "employee.offboarding_started", `Employee: ${who.name}`, `Last working day ${last}, reason: ${e.exitReason ?? "Resigned"}`, at(addDays(last, -30), "15:10"));
    log(`deactivate-${e.id}`, hr[0], "user.deactivated", `User ${who.userId}`, "User deactivated", at(addDays(last, 1), "10:05"), "Warning");
  }
  const joiners = new Map<string, number>();
  for (const e of org.employees) if (dayKey(e.startDate) >= HISTORY_START) joiners.set(dayKey(e.startDate), (joiners.get(dayKey(e.startDate)) ?? 0) + 1);
  for (const [day, n] of joiners) log(`invite-${org.slug}-${day}`, hr[0], "invitation.sent", `Organization ${org.id}`, `Sent ${n} ${n === 1 ? "invitation" : "invitations"}`, at(addDays(day, -3), "11:20"));

  log(`settings-${org.slug}`, org.admin, "org.settings_updated", "Organization settings", "Updated working days and HR email", at("2026-10-05", "12:00"));
  log(`policy-${org.slug}`, hr[0], "leave.policy_updated", "Leave policy Casual leave", "Annual allowance 8 → 10 days from 2027-01-01", at("2026-12-15", "10:10"));
  log(`window-${org.slug}`, hr[0], "leave.window_updated", "Leave booking window", "Back-dating 60 days, booking ahead 90 days", at("2026-11-18", "16:40"));
  for (const e of r.some(org.staff, 2)) log(`pwreset-${e.id}`, hr[0], "employee.password_reset", `Employee: ${e.name}`, "Issued a temporary password and signed them out everywhere", at(r.pick(["2026-10-14", "2026-11-06", "2026-12-02"]), "12:30"), "Warning");

  tally.add("audit logs", await insertAll(rows, (data) => ctx.db.auditLog.createMany({ data, skipDuplicates: true })));
}

/** The email log: every mail the app would have sent for that history, mostly delivered, a few failed. */
export async function fillEmails(ctx: Ctx, org: Org, h: History, tally: Tally) {
  const r = rng(`comms-emails-${org.id}`);
  const now = new Date();
  const { byEmp, hr, managerOf } = people(org);
  const rows: Prisma.EmailLogCreateManyInput[] = [];
  const send = (id: string, event: string, to: string[], subject: string, when: Date, cc?: string[]) => {
    const list = [...new Set(to.map((t) => t.toLowerCase()))];
    if (!list.length || when > now) return;
    const { status, error } = outcome(r);
    rows.push({
      id: demoId("email", event, id), orgId: org.id, to: list.join(", "), cc: cc?.length ? cc.map((c) => c.toLowerCase()).join(", ") : null, subject, event, status, error,
      messageId: status === "SENT" ? `<${demoId(id).slice(5, 30)}@mail.${org.domain}>` : null, createdAt: when,
    });
  };
  const approversOf = (e: Emp) => {
    const m = managerOf(e);
    return m && m.isActive ? [m.email] : hr.map((x) => x.email);
  };

  for (const l of h.leaves) {
    const e = byEmp.get(l.employeeId);
    if (!e) continue;
    send(l.id, "leave.requested", approversOf(e), `Leave request from ${e.name}`, addMinutes(l.createdAt, 1));
    if ((l.status === "APPROVED" || l.status === "REJECTED") && l.approvedAt) send(l.id, `leave.${l.status.toLowerCase()}`, [e.email], `Your leave request was ${l.status.toLowerCase()}`, addMinutes(l.approvedAt, 1));
    if (l.status === "CANCELLED" && l.cancelledAt) {
      const byOwner = l.cancelledBy === e.userId;
      if (byOwner && !l.approvedAt) continue;
      send(l.id, "leave.cancelled", byOwner ? approversOf(e) : [e.email], byOwner ? `${e.name} cancelled approved leave` : "Your leave was cancelled", addMinutes(l.cancelledAt, 1));
    }
  }
  for (const c of h.corrections) {
    const e = byEmp.get(c.employeeId);
    if (!e) continue;
    send(c.id, "attendance.correction_requested", approversOf(e), `Attendance correction from ${e.name}`, addMinutes(c.createdAt, 1));
    if ((c.status === "APPROVED" || c.status === "REJECTED") && c.decidedAt) send(c.id, `attendance.correction_${c.status.toLowerCase()}`, [e.email], `Your attendance correction was ${c.status.toLowerCase()}`, addMinutes(c.decidedAt, 1));
  }
  for (const a of h.attendance) {
    const e = byEmp.get(a.employeeId);
    if (e && a.autoClockedOut) send(a.id, "attendance.auto_clock_out", [e.email], `You didn't clock out on ${dayKey(a.date)}`, at(addDays(dayKey(a.date), 1), "00:20"));
  }
  const inviter = hr[0];
  for (const e of org.employees.filter((p) => dayKey(p.startDate) >= HISTORY_START)) {
    send(e.id, "invitation", [e.email], `${inviter.name} invited you to join ${org.name} on Monja`, at(addDays(dayKey(e.startDate), -3), "11:21"));
  }
  for (const e of h.leavers) {
    const who = byEmp.get(e.id);
    if (who && e.endDate) send(e.id, "offboarding.reminder", hr.map((x) => x.email), `Offboarding reminder: ${who.name} (last day ${dayKey(e.endDate)})`, at(addDays(dayKey(e.endDate), -5), "09:00"));
  }
  for (const e of r.some(org.employees, Math.max(2, Math.round(org.employees.length / 6)))) {
    const when = at(r.pick(["2026-10-09", "2026-10-27", "2026-11-12", "2026-12-04", "2026-12-21"]), `1${r.int(0, 7)}:${r.int(10, 59)}`);
    send(`reset-${e.id}`, "auth.password_reset_requested", [e.email], "Reset your password", when);
    send(`changed-${e.id}`, "auth.password_changed", [e.email], "Your password was changed", addMinutes(when, r.int(3, 25)));
  }
  tally.add("email logs", await insertAll(rows, (data) => ctx.db.emailLog.createMany({ data, skipDuplicates: true })));
}

function outcome(r: Rng): { status: EmailStatus; error: string | null } {
  const roll = r.next();
  if (roll < 0.88) return { status: "SENT", error: null };
  if (roll < 0.96) return { status: "LOGGED", error: null };
  return { status: "FAILED", error: r.pick(FAILURES) };
}
