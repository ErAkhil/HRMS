import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

type CorrectionForMail = { employeeId: string; date: string; checkIn: string; checkOut: string; reason: string; decisionNote?: string | null };

/** Attendance emails; MailService never throws, so callers may fire and forget. */
@Injectable()
export class AttendanceNotifier {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  private async person(employeeId: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        orgId: true, firstName: true, lastName: true, email: true,
        manager: { select: { email: true, isActive: true } },
        org: { select: { hrEmail: true } },
      },
    });
    if (!emp) return null;
    const approvers = emp.manager?.isActive
      ? [emp.manager.email]
      : (await this.prisma.user.findMany({ where: { orgId: emp.orgId, role: 'HR_ADMIN', isActive: true }, select: { email: true } })).map((u) => u.email);
    return { ...emp, name: `${emp.firstName} ${emp.lastName}`, approvers };
  }

  async autoClockedOut(employeeId: string, day: string) {
    const p = await this.person(employeeId);
    if (!p) return;
    await this.mail.send({
      orgId: p.orgId,
      to: p.email,
      event: 'attendance.auto_clock_out',
      content: {
        subject: `You didn't clock out on ${day}`,
        paragraphs: [
          `You were clocked out automatically at 11:59 PM on ${day} because you didn't clock out.`,
          'If your hours are wrong, request an attendance correction.',
        ],
        action: { label: 'Open attendance', url: `${this.mail.appUrl}/attendance/corrections` },
      },
    });
  }

  /** Sent once per person, day and kind; see IdleAlertsService for the dedupe. */
  async idleAlert(employeeId: string, day: string, type: 'LONG_IDLE' | 'SKIPPED', minutes: number) {
    const p = await this.person(employeeId);
    if (!p?.approvers.length) return;
    const what = type === 'LONG_IDLE'
      ? `${p.name} has been away for ${minutes} minutes on ${day} (break, away or other).`
      : `${p.name} skipped saying where they were for ${minutes} minutes on ${day}.`;
    await this.mail.send({
      orgId: p.orgId,
      to: p.approvers,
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
    if (!p?.approvers.length) return;
    await this.mail.send({
      orgId: p.orgId,
      to: p.approvers,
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
