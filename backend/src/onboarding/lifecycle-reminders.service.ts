import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JobRunner } from '../jobs/job-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import { manageableEmployees } from '../attendance/attendance-scope';
import { minutesOfDay, zonedInstant } from '../attendance/attendance-time';
import { parseExitTasks } from './exit-checklist.logic';
import {
  offboardingReminder, onboardingReminder, parseTasks, recipients,
  type OffboardingReminder, type OnboardingReminder,
} from './lifecycle-reminders.logic';

/** Reminders go out from this local hour, so nobody gets them at midnight. */
const SEND_FROM_MINUTE = 8 * 60;

const MANAGER = { select: { email: true, isActive: true, user: { select: { isActive: true } } } } as const;
const EXIT_CHECKLIST = { select: { tasks: true } } as const;
type ManagerRow = { email: string; isActive: boolean; user: { isActive: boolean } } | null;
const managerEmail = (m: ManagerRow) => (m?.isActive && m.user.isActive ? m.email : null);

const ONBOARDING_SUBJECT: Record<OnboardingReminder, (name: string) => string> = {
  starts_tomorrow: (n) => `${n} starts tomorrow`,
  overdue: (n) => `Onboarding overdue: ${n}`,
  incomplete: (n) => `Onboarding still open: ${n}`,
};
const OFFBOARDING_SUBJECT: Record<OffboardingReminder, (name: string) => string> = {
  last_day_in_7: (n) => `${n}'s last day is in a week`,
  last_day_tomorrow: (n) => `${n}'s last day is tomorrow`,
};

type OrgRow = { id: string; timezone: string; hrEmail: string | null };
type RunResult = { orgs: number; sent: number; skipped: number };

@Injectable()
export class LifecycleRemindersService {
  private readonly logger = new Logger(LifecycleRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly jobs: JobRunner,
  ) {}

  // Hourly, so each org is handled soon after its own 8 AM; the per-day email check makes repeats harmless.
  @Cron('10 * * * *')
  async scheduled() {
    await this.jobs.run('lifecycle-reminders', 45, async () => {
      const r = await this.runAll();
      if (r.sent) this.logger.log(`Sent ${r.sent} lifecycle reminder(s) across ${r.orgs} org(s)`);
    });
  }

  async runAll(): Promise<RunResult> {
    const orgs = await this.prisma.organization.findMany({ where: { lifecycleReminders: true }, select: { id: true, timezone: true, hrEmail: true } });
    const total: RunResult = { orgs: 0, sent: 0, skipped: 0 };
    for (const org of orgs) {
      if (!(await this.plans.hasPlan(org.id, 'PRO_MAX'))) continue;
      if (minutesOfDay(new Date(), org.timezone) < SEND_FROM_MINUTE) continue;
      try {
        const r = await this.runOrg(org);
        total.orgs++;
        total.sent += r.sent;
        total.skipped += r.skipped;
      } catch (err) {
        this.logger.warn(`Lifecycle reminders failed for org ${org.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return total;
  }

  /** "Run now" for one org: ignores the send hour, still never repeats a reminder on the same day. */
  async runNow(user: JwtPayload, ip: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: user.orgId }, select: { id: true, timezone: true, hrEmail: true, lifecycleReminders: true } });
    if (!org) throw new NotFoundException('Organization not found');
    if (!org.lifecycleReminders) return { sent: 0, skipped: 0, disabled: true };
    const r = await this.runOrg(org);
    await this.audit.log(user, { action: 'onboarding.reminders_run', resource: 'Lifecycle reminders', details: `${r.sent} sent, ${r.skipped} already sent today`, ipAddress: ip });
    return { ...r, disabled: false };
  }

  async settings(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { lifecycleReminders: true } });
    if (!org) throw new NotFoundException('Organization not found');
    return { enabled: org.lifecycleReminders, available: await this.plans.hasPlan(orgId, 'PRO_MAX') };
  }

  async setEnabled(enabled: boolean, user: JwtPayload, ip: string) {
    if (enabled && !(await this.plans.hasPlan(user.orgId, 'PRO_MAX'))) {
      throw new ForbiddenException({ message: 'This feature requires the PRO MAX plan or higher', code: 'PLAN_REQUIRED', requiredPlan: 'PRO_MAX' });
    }
    await this.prisma.organization.update({ where: { id: user.orgId }, data: { lifecycleReminders: enabled } });
    await this.audit.log(user, { action: 'onboarding.reminders_toggled', resource: 'Lifecycle reminders', details: enabled ? 'On' : 'Off', ipAddress: ip });
    return this.settings(user.orgId);
  }

  /** The manual "send reminder" button on an offboarding record. Works on every plan: it's a one-off, not automation. */
  async remindExit(employeeId: string, user: JwtPayload) {
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException();
    const e = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: employeeId, exitReason: { not: null } }] },
      select: { firstName: true, lastName: true, endDate: true, exitChecklist: EXIT_CHECKLIST, manager: MANAGER, org: { select: { id: true, timezone: true, hrEmail: true } } },
    });
    if (!e) throw new NotFoundException('Offboarding record not found, or you are not allowed to send reminders for it');
    const name = `${e.firstName} ${e.lastName}`;
    const to = recipients(managerEmail(e.manager), await this.hrEmails(e.org));
    if (to) {
      await this.mail.send({
        orgId: user.orgId, ...to, event: 'offboarding.reminder',
        content: this.exitContent(name, e.endDate ? toKey(e.endDate) : null, e.exitChecklist?.tasks),
      });
    }
    return { success: !!to, name };
  }

  private async hrEmails(org: OrgRow) {
    if (org.hrEmail) return [org.hrEmail];
    const hr = await this.prisma.user.findMany({ where: { orgId: org.id, isActive: true, role: 'HR_ADMIN' }, select: { email: true } });
    if (hr.length) return hr.map((u) => u.email);
    const admins = await this.prisma.user.findMany({ where: { orgId: org.id, isActive: true, role: 'SUPER_ADMIN' }, select: { email: true } });
    return admins.map((u) => u.email);
  }

  private async runOrg(org: OrgRow) {
    const today = todayIn(org.timezone);
    const since = zonedInstant(today, 0, org.timezone);
    const hr = await this.hrEmails(org);
    const [records, leavers] = await Promise.all([
      this.prisma.onboardingRecord.findMany({
        where: { status: { in: ['NOT_STARTED', 'IN_PROGRESS'] }, employee: { orgId: org.id, isActive: true } },
        select: { startDate: true, dueDate: true, tasks: true, employee: { select: { firstName: true, lastName: true, manager: MANAGER } } },
      }),
      this.prisma.employee.findMany({
        where: { orgId: org.id, isActive: true, exitReason: { not: null }, endDate: { gte: toDate(addDays(today, 1)), lt: toDate(addDays(today, 8)) } },
        select: { firstName: true, lastName: true, endDate: true, exitChecklist: EXIT_CHECKLIST, manager: MANAGER },
      }),
    ]);

    const out = { sent: 0, skipped: 0 };
    const deliver = async (event: string, subjectLine: string, manager: ManagerRow, content: { paragraphs: string[]; action: { label: string; url: string } }) => {
      const to = recipients(managerEmail(manager), hr);
      if (!to) return;
      const already = await this.prisma.emailLog.count({ where: { orgId: org.id, event, subject: subjectLine, createdAt: { gte: since } } });
      if (already) {
        out.skipped++;
        return;
      }
      await this.mail.send({ orgId: org.id, ...to, event, content: { ...content, subject: subjectLine } });
      out.sent++;
    };

    for (const r of records) {
      const tasks = parseTasks(r.tasks);
      const kind = onboardingReminder({ startDate: r.startDate ? toKey(r.startDate) : null, dueDate: r.dueDate ? toKey(r.dueDate) : null, tasks }, today);
      if (!kind) continue;
      const name = `${r.employee.firstName} ${r.employee.lastName}`;
      const pending = tasks.filter((t) => !t.done).map((t) => t.title);
      await deliver('onboarding.reminder', ONBOARDING_SUBJECT[kind](name), r.employee.manager, {
        paragraphs: [
          kind === 'starts_tomorrow' ? `${name} starts tomorrow.` : `${name}'s onboarding still has ${pending.length} open task(s).`,
          ...(pending.length ? [`Open tasks: ${pending.join(', ')}.`] : []),
        ],
        action: { label: 'Open onboarding', url: `${this.mail.appUrl}/onboarding` },
      });
    }
    for (const e of leavers) {
      const lastDay = toKey(e.endDate as Date);
      const kind = offboardingReminder(lastDay, today);
      if (!kind) continue;
      const name = `${e.firstName} ${e.lastName}`;
      await deliver('offboarding.reminder', OFFBOARDING_SUBJECT[kind](name), e.manager, this.exitContent(name, lastDay, e.exitChecklist?.tasks));
    }
    return out;
  }

  private exitContent(name: string, lastDay: DayKey | null, tasks: unknown) {
    const open = parseExitTasks(tasks).filter((t) => !t.done);
    return {
      subject: lastDay ? `Offboarding reminder: ${name} (last day ${lastDay})` : `Offboarding reminder: ${name}`,
      paragraphs: [
        lastDay ? `${name}'s last working day is ${lastDay}.` : `${name} is being offboarded.`,
        open.length ? `Still to do: ${open.map((t) => t.title).join(', ')}.` : 'Every exit task is ticked off.',
      ],
      action: { label: 'Open offboarding', url: `${this.mail.appUrl}/onboarding/offboarding` },
    };
  }
}
