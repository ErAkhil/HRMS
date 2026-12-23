import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { addDays, toDate, toKey, type DayKey } from '../leave/leave-dates';
import { manageableEmployees } from './attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService, type AttendanceOrgContext } from './attendance-context.service';
import { compOffDaysFor } from './attendance-status.logic';

@Injectable()
export class CompOffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly audit: AuditService,
  ) {}

  /** Re-derives one person's credit for one day from their attendance. Revoked credits stay revoked. */
  async syncDay(ctx: AttendanceOrgContext, employeeId: string, day: DayKey, db: Prisma.TransactionClient = this.prisma) {
    if (!ctx.advanced) return;
    const date = toDate(day);
    const [existing, record, working] = await Promise.all([
      db.compOff.findUnique({ where: { employeeId_date: { employeeId, date } } }),
      db.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId, date } }, select: { checkOut: true, hoursWorked: true, autoClockedOut: true } }),
      this.context.isWorkingDay(ctx, day, db),
    ]);
    if (existing?.revoked) return;

    // An automatic clock-out means the real hours are unknown; a correction has to set them first.
    const worked = record?.checkOut && !record.autoClockedOut ? Math.round(Number(record.hoursWorked ?? 0) * 60) : 0;
    const days = working ? 0 : compOffDaysFor(worked, ctx.compOff.fullDayMinutes, ctx.compOff.halfDayMinutes);
    if (!days) {
      if (existing) await db.compOff.delete({ where: { id: existing.id } });
      return;
    }
    const expiresOn = ctx.compOff.validDays > 0 ? toDate(addDays(day, ctx.compOff.validDays)) : null;
    await db.compOff.upsert({
      where: { employeeId_date: { employeeId, date } },
      create: { orgId: ctx.orgId, employeeId, date, days, workedMinutes: worked, expiresOn },
      update: { days, workedMinutes: worked, expiresOn },
    });
  }

  async list(user: JwtPayload, employeeId?: string) {
    const scope = manageableEmployees(user);
    const target = employeeId ?? user.employeeId;
    if (!target) return [];
    if (target !== user.employeeId) {
      if (!scope) throw new NotFoundException('Employee not found');
      const allowed = await this.prisma.employee.count({ where: { id: target, ...scope } });
      if (!allowed) throw new NotFoundException('Employee not found');
    }
    const rows = await this.prisma.compOff.findMany({
      where: { orgId: user.orgId, employeeId: target },
      orderBy: { date: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      date: toKey(r.date),
      days: Number(r.days),
      workedMinutes: r.workedMinutes,
      expiresOn: r.expiresOn ? toKey(r.expiresOn) : null,
      revoked: r.revoked,
    }));
  }

  async setRevoked(id: string, revoked: boolean, user: JwtPayload, ipAddress: string) {
    const credit = await this.prisma.compOff.findFirst({
      where: { id, orgId: user.orgId },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });
    if (!credit) throw new NotFoundException('Comp-off not found');
    if (credit.employeeId === user.employeeId) throw new BadRequestException("You can't change your own comp-off");
    await this.prisma.compOff.update({
      where: { id },
      data: revoked ? { revoked: true, revokedBy: user.sub, revokedAt: new Date() } : { revoked: false, revokedBy: null, revokedAt: null },
    });
    await this.audit.log(user, {
      action: revoked ? 'attendance.comp_off_revoked' : 'attendance.comp_off_restored',
      resource: `Comp-off ${credit.employee.firstName} ${credit.employee.lastName} ${toKey(credit.date)}`,
      ipAddress,
    });
    return { success: true };
  }
}
