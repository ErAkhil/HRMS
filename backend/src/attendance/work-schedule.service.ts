import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PlanService } from '../plan/plan.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService } from './attendance-context.service';
import { DEFAULT_SCHEDULE } from './attendance-status.logic';
import { parseHHMM } from './attendance-time';
import type { CreateWorkScheduleDto } from './dto/work-schedule.dto';
import type { UpdateAttendanceSettingsDto } from './dto/attendance-settings.dto';

const COMP_OFF_FIELDS = ['compOffFullDayMinutes', 'compOffHalfDayMinutes', 'compOffValidDays'] as const;

@Injectable()
export class WorkScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlanService,
    private readonly context: AttendanceContextService,
  ) {}

  async list(orgId: string) {
    const rows = await this.prisma.workSchedule.findMany({
      where: { orgId },
      include: { _count: { select: { employees: { where: { isActive: true } } } } },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return {
      fallback: rows.some((r) => r.isDefault) ? null : DEFAULT_SCHEDULE,
      schedules: rows.map(({ _count, ...r }) => ({ ...r, employeeCount: _count.employees })),
    };
  }

  private validate(dto: CreateWorkScheduleDto) {
    const start = parseHHMM(dto.startTime);
    const end = parseHHMM(dto.endTime);
    if (start === null || end === null) throw new BadRequestException('Times must be HH:MM');
    if (end <= start) throw new BadRequestException('The end time must be after the start time (overnight shifts are not supported)');
    if (dto.breakMinutes >= end - start) throw new BadRequestException('The break must be shorter than the shift');
  }

  async save(dto: CreateWorkScheduleDto, user: JwtPayload, ip: string, id?: string) {
    this.validate(dto);
    const existing = id ? await this.prisma.workSchedule.findFirst({ where: { id, orgId: user.orgId } }) : null;
    if (id && !existing) throw new NotFoundException('Schedule not found');
    if (existing?.isDefault && dto.isDefault === false) throw new BadRequestException('Make another schedule the default instead');
    // The first schedule becomes the default so there is always exactly one once any exist.
    const first = !id && (await this.prisma.workSchedule.count({ where: { orgId: user.orgId } })) === 0;
    const isDefault = first || dto.isDefault === true || existing?.isDefault === true;
    const data = {
      name: dto.name.trim(), startTime: dto.startTime, endTime: dto.endTime,
      breakMinutes: dto.breakMinutes, lateGraceMinutes: dto.lateGraceMinutes, earlyGraceMinutes: dto.earlyGraceMinutes, isDefault,
    };
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        if (isDefault) await tx.workSchedule.updateMany({ where: { orgId: user.orgId, isDefault: true, ...(id ? { NOT: { id } } : {}) }, data: { isDefault: false } });
        return id ? tx.workSchedule.update({ where: { id }, data }) : tx.workSchedule.create({ data: { ...data, orgId: user.orgId } });
      });
      await this.audit.log(user, { action: id ? 'attendance.schedule_updated' : 'attendance.schedule_created', resource: `Work schedule ${saved.name}`, details: `${saved.startTime}–${saved.endTime}`, ipAddress: ip });
      return saved;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('A schedule with this name already exists');
      throw err;
    }
  }

  async remove(id: string, user: JwtPayload, ip: string) {
    const row = await this.prisma.workSchedule.findFirst({ where: { id, orgId: user.orgId }, include: { _count: { select: { employees: true } } } });
    if (!row) throw new NotFoundException('Schedule not found');
    if (row.isDefault) throw new BadRequestException("The default schedule can't be deleted");
    if (row._count.employees) throw new BadRequestException(`${row._count.employees} employee(s) use this schedule. Move them first.`);
    await this.prisma.workSchedule.delete({ where: { id } });
    await this.audit.log(user, { action: 'attendance.schedule_deleted', resource: `Work schedule ${row.name}`, ipAddress: ip });
    return { success: true };
  }

  /** scheduleId null puts the employees back on the org default. */
  async assign(scheduleId: string | null, employeeIds: string[], user: JwtPayload, ip: string) {
    if (scheduleId && !(await this.prisma.workSchedule.count({ where: { id: scheduleId, orgId: user.orgId } }))) {
      throw new NotFoundException('Schedule not found');
    }
    const { count } = await this.prisma.employee.updateMany({ where: { id: { in: employeeIds }, orgId: user.orgId }, data: { workScheduleId: scheduleId } });
    await this.audit.log(user, { action: 'attendance.schedule_assigned', resource: 'Work schedules', details: `${count} employee(s) → ${scheduleId ?? 'default'}`, ipAddress: ip });
    return { updated: count };
  }

  async employees(orgId: string) {
    return this.prisma.employee.findMany({
      where: { orgId, isActive: true },
      select: { id: true, firstName: true, lastName: true, title: true, workScheduleId: true, department: { select: { name: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  async settings(orgId: string) {
    const ctx = await this.context.forOrg(orgId);
    return { requireLocation: ctx.requireLocation, minHours: ctx.minHours, advanced: ctx.advanced, ...prefixed(ctx.compOff), timezone: ctx.timezone };
  }

  async updateSettings(dto: UpdateAttendanceSettingsDto, user: JwtPayload, ip: string) {
    if (COMP_OFF_FIELDS.some((f) => dto[f] !== undefined) && !(await this.plans.hasPlan(user.orgId, 'PRO'))) {
      throw new ForbiddenException({ message: 'Comp-off rules require the PRO plan or higher', code: 'PLAN_REQUIRED', requiredPlan: 'PRO' });
    }
    const before = await this.settings(user.orgId);
    const full = dto.compOffFullDayMinutes ?? before.compOffFullDayMinutes;
    const half = dto.compOffHalfDayMinutes ?? before.compOffHalfDayMinutes;
    if (half >= full) throw new BadRequestException('Half-day comp-off minutes must be less than full-day minutes (or 0 to turn half days off)');
    await this.prisma.organization.update({
      where: { id: user.orgId },
      data: {
        attendanceRequireLocation: dto.requireLocation,
        attendanceMinHours: dto.minHours,
        compOffFullDayMinutes: dto.compOffFullDayMinutes,
        compOffHalfDayMinutes: dto.compOffHalfDayMinutes,
        compOffValidDays: dto.compOffValidDays,
      },
    });
    const changed = (Object.keys(dto) as (keyof UpdateAttendanceSettingsDto)[]).filter((k) => dto[k] !== undefined && dto[k] !== before[k]);
    if (changed.length) {
      await this.audit.log(user, {
        action: 'attendance.settings_updated',
        resource: 'Attendance settings',
        details: changed.map((k) => `${k}: ${String(before[k])} → ${String(dto[k])}`).join(', '),
        ipAddress: ip,
      });
    }
    return this.settings(user.orgId);
  }
}

function prefixed(c: { fullDayMinutes: number; halfDayMinutes: number; validDays: number }) {
  return { compOffFullDayMinutes: c.fullDayMinutes, compOffHalfDayMinutes: c.halfDayMinutes, compOffValidDays: c.validDays };
}
