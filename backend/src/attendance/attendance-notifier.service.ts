import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { LeaveApprovalsService } from '../leave/leave-approvals.service';

type CorrectionForMail = { employeeId: string; date: string; checkIn: string; checkOut: string; reason: string; decisionNote?: string | null };

/** Attendance emails; MailService never throws, so callers may fire and forget. */
@Injectable()
export class AttendanceNotifier {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService, private readonly approvals: LeaveApprovalsService) {}

  private async person(employeeId: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        orgId: true, firstName: true, lastName: true, email: true, managerId: true,
        org: { select: { hrEmail: true } },
      },
    });
    return emp && { ...emp, name: `${emp.firstName} ${emp.lastName}` };
  }

  /** closedAt is the recorded clock-out in words, such as "11:59 PM on 2026-12-16". */
  async autoClockedOut(employeeId: string, day: string, closedAt: string) {
    const p = await this.person(employeeId);
    if (!p) return;
    await this.mail.send({
      orgId: p.orgId,
      to: p.email,
      event: 'attendance.auto_clock_out',
      content: {
        subject: `You didn't clock out on ${day}`,
        paragraphs: [
          `You were clocked out automatically at ${closedAt} because you didn't clock out.`,
          'If your hours are wrong, request an attendance correction.',
        ],
        action: { label: 'Open attendance', url: `${this.mail.appUrl}/attendance/corrections` },
      },
    });
  }

  /** Sent once per person, day and kind; see IdleAlertsService for the dedupe. */
  async idleAlert(employeeId: string, day: string, type: 'LONG_IDLE' | 'SKIPPED', minutes: number) {
    const p = await this.person(employeeId);
    // A handover covers approvals, not idle time, so a stand-in couldn't open this.
    const to = p ? await this.approvals.managerOrHr(p.orgId, employeeId, p.managerId, false) : [];
    if (!p || !to.length) return;
    const what = type === 'LONG_IDLE'
      ? `${p.name} has been away for ${minutes} minutes on ${day} (break, away or other).`
      : `${p.name} skipped saying where they were for ${minutes} minutes on ${day}.`;
    await this.mail.send({
      orgId: p.orgId,
      to,
      event: 'attendance.idle_alert',
      content: {
        subject: type === 'LONG_IDLE' ? `Long idle time: ${p.name}` : `Unexplained idle time: ${p.name}`,
        paragraphs: [what],
        action: { label: 'Review idle time', url: `${this.mail.appUrl}/attendance/idle` },
      },
    });
  }

  async correctionRequested(c: CorrectionForMail) {
    const p = await this.person(c.employeeId);
    const to = p ? await this.approvals.managerOrHr(p.orgId, c.employeeId, p.managerId) : [];
    if (!p || !to.length) return;
    await this.mail.send({
      orgId: p.orgId,
      to,
      cc: p.org.hrEmail ?? undefined,
      event: 'attendance.correction_requested',
      content: {
        subject: `Attendance correction from ${p.name}`,
        paragraphs: [`${p.name} asked to set ${c.date} to ${c.checkIn}–${c.checkOut}.`, `Reason: ${c.reason}`],
        action: { label: 'Review request', url: `${this.mail.appUrl}/attendance/corrections` },
      },
    });
  }

  async correctionDecided(c: CorrectionForMail, approved: boolean, deciderName: string) {
    const p = await this.person(c.employeeId);
    if (!p) return;
    const verb = approved ? 'approved' : 'rejected';
    await this.mail.send({
      orgId: p.orgId,
      to: p.email,
      event: `attendance.correction_${verb}`,
      content: {
        subject: `Your attendance correction was ${verb}`,
        paragraphs: [
          `${deciderName} ${verb} your correction for ${c.date} (${c.checkIn}–${c.checkOut}).`,
          ...(c.decisionNote ? [`Note: ${c.decisionNote}`] : []),
        ],
        action: { label: 'Open attendance', url: `${this.mail.appUrl}/attendance/corrections` },
      },
    });
  }
}
