import { Injectable } from '@nestjs/common';
import type { HalfDayPeriod, LeaveType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { DEFAULT_POLICIES } from './leave-policy.defaults';
import { toKey } from './leave-dates';
import { resolvePreferences } from '../auth/preferences.logic';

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
        org: { select: { hrEmail: true } },
      },
    });
    return emp && { ...emp, name: `${emp.firstName} ${emp.lastName}`, hrEmail: emp.org.hrEmail };
  }

  /** The addresses whose owners still want leave emails ("Leave approvals" on; unset counts as on). One query for all. */
  private async wanting(orgId: string, emails: string[]): Promise<string[]> {
    if (!emails.length) return [];
    const users = await this.prisma.user.findMany({
      where: { orgId, email: { in: emails, mode: 'insensitive' } },
      select: { email: true, preferences: true },
    });
    const off = new Set(
      users.filter((u) => !resolvePreferences(u.preferences).notifications.leaveApprovals).map((u) => u.email.toLowerCase()),
    );
    return emails.filter((e) => !off.has(e.toLowerCase()));
  }

  async requested(leave: LeaveForMail, approvers: string[]) {
    const p = await this.people(leave.employeeId);
    if (!p) return;
    // The company's HR inbox is not a person with settings: it still hears about requests when every approver opted out.
    const to = await this.wanting(p.orgId, approvers);
    const hr = p.hrEmail ? [p.hrEmail] : [];
    if (!to.length && !hr.length) return;
    await this.mail.send({
      orgId: p.orgId,
      to: to.length ? to : hr,
      cc: to.length ? hr : undefined,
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
    const to = p && (await this.wanting(p.orgId, [p.email]));
    if (!p || !to?.length) return;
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

  /** With `approvers` the employee withdrew it, so tell them; null means someone else cancelled it, so tell the employee. */
  async cancelled(leave: LeaveForMail, approvers: string[] | null, cancellerName: string) {
    const p = await this.people(leave.employeeId);
    const byOwner = approvers !== null;
    if (!p || approvers?.length === 0) return;
    const to = await this.wanting(p.orgId, approvers ?? [p.email]);
    if (!to.length) return;
    await this.mail.send({
      orgId: p.orgId,
      to,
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
