import { Injectable } from '@nestjs/common';
import type { HalfDayPeriod, LeaveType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { DEFAULT_POLICIES } from './leave-policy.defaults';
import { toKey } from './leave-dates';

type LeaveForMail = {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: Date;
  endDate: Date;
  days: number | { toString(): string };
  halfDay: boolean;
  halfDayPeriod: HalfDayPeriod | null;
  reason: string;
  decisionNote?: string | null;
};

const describe = (l: LeaveForMail) => {
  const label = DEFAULT_POLICIES[l.leaveType].label;
  const start = toKey(l.startDate);
  const end = toKey(l.endDate);
  const when = l.halfDay
    ? `${start} (${l.halfDayPeriod === 'FIRST' ? 'first' : 'second'} half)`
    : start === end ? start : `${start} to ${end}`;
  return `${label}, ${when} — ${Number(l.days)} day(s)`;
};

/** Leave emails. Every method is fire-and-forget safe: MailService never throws. */
@Injectable()
export class LeaveNotifier {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  private async people(employeeId: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        orgId: true, firstName: true, lastName: true, email: true,
        manager: { select: { email: true, isActive: true, user: { select: { isActive: true } } } },
        org: { select: { hrEmail: true } },
      },
    });
    if (!emp) return null;
    const managerEmail = emp.manager?.isActive && emp.manager.user.isActive ? emp.manager.email : null;
    // Without a manager, HR admins decide, so they need the email instead.
    const approvers = managerEmail
      ? [managerEmail]
      : (await this.prisma.user.findMany({ where: { orgId: emp.orgId, role: 'HR_ADMIN', isActive: true }, select: { email: true } })).map((u) => u.email);
    return { ...emp, name: `${emp.firstName} ${emp.lastName}`, approvers, hrEmail: emp.org.hrEmail };
  }

  /** `approvers` overrides the manager/HR default when an approval chain decides who is next. */
  async requested(leave: LeaveForMail, approvers?: string[]) {
    const p = await this.people(leave.employeeId);
    const to = approvers ?? p?.approvers ?? [];
    if (!p || !to.length) return;
    await this.mail.send({
      orgId: p.orgId,
      to,
      cc: p.hrEmail ?? undefined,
      event: 'leave.requested',
      content: {
        subject: `Leave request from ${p.name}`,
        paragraphs: [`${p.name} has requested ${describe(leave)}.`, `Reason: ${leave.reason}`],
        action: { label: 'Review request', url: `${this.mail.appUrl}/leave/approvals` },
      },
    });
  }

  async decided(leave: LeaveForMail, status: 'APPROVED' | 'REJECTED', deciderName: string) {
    const p = await this.people(leave.employeeId);
    if (!p) return;
    const verb = status === 'APPROVED' ? 'approved' : 'rejected';
    await this.mail.send({
      orgId: p.orgId,
      to: p.email,
      event: `leave.${verb}`,
      content: {
        subject: `Your leave request was ${verb}`,
        paragraphs: [
          `${deciderName} ${verb} your request: ${describe(leave)}.`,
          ...(leave.decisionNote ? [`Note: ${leave.decisionNote}`] : []),
        ],
        action: { label: 'View my leave', url: `${this.mail.appUrl}/leave` },
      },
    });
  }

  /** byOwner: the employee withdrew it (tell approvers); otherwise someone else cancelled it (tell the employee). */
  async cancelled(leave: LeaveForMail, byOwner: boolean, cancellerName: string) {
    const p = await this.people(leave.employeeId);
    if (!p) return;
    await this.mail.send({
      orgId: p.orgId,
      to: byOwner ? p.approvers : p.email,
      cc: byOwner ? p.hrEmail ?? undefined : undefined,
      event: 'leave.cancelled',
      content: {
        subject: byOwner ? `${p.name} cancelled approved leave` : 'Your leave was cancelled',
        paragraphs: [byOwner
          ? `${p.name} cancelled previously approved ${describe(leave)}.`
          : `${cancellerName} cancelled your ${describe(leave)}.`],
        action: { label: 'Open leave', url: `${this.mail.appUrl}/leave` },
      },
    });
  }
}
