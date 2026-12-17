import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import type { JwtPayload } from '../../auth/types/jwt-payload.type';
import { isDayKey, toDate, todayIn } from '../../leave/leave-dates';
import { AttendanceContextService } from '../attendance-context.service';
import { manageableEmployees } from '../attendance-scope';
import { settingsProblem, totals } from './idle.logic';
import { periodView } from './idle.service';
import type { IdleExemptDto, IdleSettingsDto } from './dto/idle.dto';

@Injectable()
export class IdleAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly context: AttendanceContextService,
  ) {}

  async updateSettings(dto: IdleSettingsDto, user: JwtPayload, ip: string) {
    const problem = settingsProblem(dto.idleMinutes, dto.idleAlertMinutes);
    if (problem) throw new BadRequestException(problem);
    const org = await this.prisma.organization.update({
      where: { id: user.orgId },
      data: { idleMinutes: dto.idleMinutes, idleAlertMinutes: dto.idleAlertMinutes },
      select: { idleMinutes: true, idleAlertMinutes: true },
    });
    await this.audit.log(user, {
      action: 'attendance.idle_settings_updated',
      resource: 'Idle tracking',
      details: org.idleMinutes ? `Ask after ${org.idleMinutes} min · alert at ${org.idleAlertMinutes} min` : 'Turned off',
      ipAddress: ip,
    });
    return org;
  }

  async setExempt(dto: IdleExemptDto, user: JwtPayload, ip: string) {
    const { count } = await this.prisma.employee.updateMany({ where: { id: { in: dto.employeeIds }, orgId: user.orgId }, data: { idleExempt: dto.exempt } });
    await this.audit.log(user, {
      action: 'attendance.idle_exempt_updated',
      resource: 'Idle tracking',
      details: `${count} employee(s) ${dto.exempt ? 'exempted' : 'tracked again'}`,
      ipAddress: ip,
    });
    return { updated: count };
  }

  employees(orgId: string) {
    return this.prisma.employee.findMany({
      where: { orgId, isActive: true },
      select: { id: true, firstName: true, lastName: true, title: true, idleExempt: true, department: { select: { name: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  async team(user: JwtPayload, date?: string) {
    const team = manageableEmployees(user);
    if (!team) throw new ForbiddenException('You do not review idle time');
    if (date !== undefined && !isDayKey(date)) throw new BadRequestException('Choose a valid date');
    const day = date ?? todayIn((await this.context.forOrg(user.orgId)).timezone);
    const employees = await this.prisma.employee.findMany({
      where: {
        AND: [team, { orgId: user.orgId }],
        ...(user.employeeId && { id: { not: user.employeeId } }),
        idlePeriods: { some: { date: toDate(day) } },
      },
      select: {
        id: true, firstName: true, lastName: true, title: true, avatarUrl: true,
        idlePeriods: { where: { date: toDate(day) }, orderBy: { start: 'asc' } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return {
      date: day,
      rows: employees.map(({ idlePeriods, ...employee }) => ({ employee, ...totals(idlePeriods), periods: idlePeriods.map(periodView) })),
    };
  }
}
