import { Injectable } from '@nestjs/common';
import type { LeaveType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { eachDay, toDate, toKey, weekday } from './leave-dates';
import { isRemote } from './leave-policy.defaults';

type Leave = { orgId: string; employeeId: string; leaveType: LeaveType; startDate: Date; endDate: Date; halfDay: boolean };

/** Keeps attendance in step with approved time off. Remote work and half days still need a clock-in. */
@Injectable()
export class LeaveAttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async workingDates(leave: Leave) {
    const [org, holidays] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: leave.orgId }, select: { workDays: true } }),
      this.prisma.holiday.findMany({
        where: { orgId: leave.orgId, optional: false, date: { gte: leave.startDate, lte: leave.endDate } },
        select: { date: true },
      }),
    ]);
    const workDays = org?.workDays ?? [1, 2, 3, 4, 5];
    const off = new Set(holidays.map((h) => toKey(h.date)));
    return [...eachDay(toKey(leave.startDate), toKey(leave.endDate))]
      .filter((d) => workDays.includes(weekday(d)) && !off.has(d))
      .map(toDate);
  }

  async markOnLeave(leave: Leave) {
    if (isRemote(leave.leaveType) || leave.halfDay) return;
    const dates = await this.workingDates(leave);
    if (!dates.length) return;

    const existing = await this.prisma.attendanceRecord.findMany({
      where: { employeeId: leave.employeeId, date: { in: dates } },
      select: { id: true, date: true, status: true, checkIn: true, checkOut: true },
    });
    const seen = new Set(existing.map((r) => toKey(r.date)));
    await this.prisma.attendanceRecord.createMany({
      data: dates.filter((d) => !seen.has(toKey(d))).map((date) => ({ employeeId: leave.employeeId, date, status: 'ON_LEAVE' as const })),
      skipDuplicates: true,
    });
    // Days the person actually clocked in keep their real attendance.
    const updatable = existing.filter((r) => r.status !== 'ON_LEAVE' && !r.checkIn && !r.checkOut).map((r) => r.id);
    if (updatable.length) {
      await this.prisma.attendanceRecord.updateMany({ where: { id: { in: updatable } }, data: { status: 'ON_LEAVE' } });
    }
  }

  /** Undo markOnLeave after an approved leave is cancelled; days with real clock-ins are left alone. */
  async clearOnLeave(leave: Leave) {
    if (isRemote(leave.leaveType) || leave.halfDay) return;
    await this.prisma.attendanceRecord.deleteMany({
      where: {
        employeeId: leave.employeeId,
        status: 'ON_LEAVE',
        checkIn: null,
        checkOut: null,
        date: { gte: leave.startDate, lte: leave.endDate },
      },
    });
  }
}
