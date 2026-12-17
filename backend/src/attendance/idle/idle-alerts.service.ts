import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type IdleAlertType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import { toDate, toKey, type DayKey } from '../../leave/leave-dates';
import { AttendanceNotifier } from '../attendance-notifier.service';
import { manageableEmployees } from '../attendance-scope';
import { totals } from './idle.logic';

@Injectable()
export class IdleAlertsService {
  constructor(private readonly prisma: PrismaService, private readonly notifier: AttendanceNotifier) {}

  /** Raises, updates or quietly drops the day's alerts for one person after an answer. */
  async evaluate(orgId: string, employeeId: string, day: DayKey) {
    const date = toDate(day);
    const [org, periods] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { idleAlertMinutes: true } }),
      this.prisma.idlePeriod.findMany({ where: { employeeId, date }, select: { minutes: true, category: true } }),
    ]);
    const t = totals(periods);
    const wanted: [IdleAlertType, number][] = [];
    if (t.deductedMinutes >= org.idleAlertMinutes) wanted.push(['LONG_IDLE', t.deductedMinutes]);
    if (t.skippedMinutes > 0) wanted.push(['SKIPPED', t.skippedMinutes]);
    for (const [type, minutes] of wanted) {
      const key = { employeeId_date_type: { employeeId, date, type } };
      const existing = await this.prisma.idleAlert.findUnique({ where: key, select: { id: true } });
      if (existing) {
        // Updates keep the figure current but never email again, so one bad day sends one message per kind.
        await this.prisma.idleAlert.update({ where: key, data: { minutes } });
        continue;
      }
      try {
        await this.prisma.idleAlert.create({ data: { orgId, employeeId, date, type, minutes } });
      } catch (err) {
        // Another answer raised the same alert a moment earlier; that one sent the email.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }
      void this.notifier.idleAlert(employeeId, day, type, minutes);
    }
  }

  async list(user: JwtPayload, status: 'open' | 'all') {
    const team = manageableEmployees(user);
    if (!team) throw new ForbiddenException('You do not review idle alerts');
    const rows = await this.prisma.idleAlert.findMany({
      where: {
        orgId: user.orgId,
        employee: team,
        ...(user.employeeId && { employeeId: { not: user.employeeId } }),
        ...(status === 'open' && { resolvedAt: null }),
      },
      include: { employee: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map((a) => ({
      id: a.id,
      date: toKey(a.date),
      type: a.type,
      minutes: a.minutes,
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      employee: a.employee,
    }));
  }

  async resolve(id: string, user: JwtPayload) {
    const team = manageableEmployees(user);
    if (!team) throw new ForbiddenException('You do not review idle alerts');
    const alert = await this.prisma.idleAlert.findFirst({
      where: { id, orgId: user.orgId, employee: team, ...(user.employeeId && { employeeId: { not: user.employeeId } }) },
    });
    if (!alert) throw new NotFoundException('Alert not found');
    if (!alert.resolvedAt) await this.prisma.idleAlert.update({ where: { id }, data: { resolvedAt: new Date(), resolvedBy: user.sub } });
    return { ok: true };
  }
}
