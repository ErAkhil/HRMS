import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { LeaveType } from '@prisma/client';
import type { ApplyLeaveDto } from './dto/apply-leave.dto';

// Annual entitlement per tracked leave type; matches what the seed provisions. Types not listed (unpaid, parental, other) are not capped.
const DEFAULT_ENTITLEMENT: Partial<Record<LeaveType, number>> = { ANNUAL: 24, SICK: 12, CASUAL: 6 };

@Injectable()
export class LeaveService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyBalances(user: JwtPayload) {
    if (!user.employeeId) return [];
    const year = new Date().getFullYear();
    // New hires and the first visit of a new year would otherwise show "no balance" until their first application.
    await this.prisma.leaveBalance.createMany({
      data: Object.entries(DEFAULT_ENTITLEMENT).map(([leaveType, total]) => ({
        employeeId: user.employeeId as string,
        leaveType: leaveType as LeaveType,
        year,
        total: total as number,
      })),
      skipDuplicates: true,
    });
    const rows = await this.prisma.leaveBalance.findMany({
      where: { employeeId: user.employeeId, year },
      orderBy: { leaveType: 'asc' },
    });
    return rows.map((b) => ({ ...b, updatedAt: b.updatedAt.toISOString() }));
  }

  async getRequests(user: JwtPayload, status?: string, scope?: 'mine' | 'approvals') {
    const isPrivileged = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'MANAGER';

    const where: Record<string, unknown> = { employee: { orgId: user.orgId } };
    if (scope === 'mine' || !isPrivileged) {
      // No employee profile means nothing is "mine"; never fall through to the whole org.
      where.employeeId = user.employeeId ?? '__none__';
    } else if (scope === 'approvals' && user.employeeId && user.role !== 'SUPER_ADMIN') {
      where.employeeId = { not: user.employeeId };
    }
    if (status && status !== 'All') where.status = status;

    const rows = await this.prisma.leaveRequest.findMany({
      where,
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, avatarUrl: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => ({
      ...r,
      startDate: r.startDate.toISOString(),
      endDate: r.endDate.toISOString(),
      approvedAt: r.approvedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async applyLeave(dto: ApplyLeaveDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end < start) throw new BadRequestException('End date cannot be before start date');
    const days = Math.ceil((end.getTime() - start.getTime()) / 86_400_000) + 1;

    const overlapping = await this.prisma.leaveRequest.findFirst({
      where: {
        employeeId: user.employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
      select: { id: true },
    });
    if (overlapping) throw new ConflictException('You already have a leave request covering these dates');

    const balance = await this.findOrProvisionBalance(user.employeeId, dto.leaveType, start.getFullYear());

    if (balance && balance.total - balance.used - balance.pending < days) {
      throw new BadRequestException('Insufficient leave balance');
    }

    const request = await this.prisma.leaveRequest.create({
      data: {
        employeeId: user.employeeId,
        leaveType: dto.leaveType,
        startDate: start,
        endDate: end,
        days,
        reason: dto.reason,
      },
    });

    if (balance) {
      await this.prisma.leaveBalance.update({
        where: { id: balance.id },
        data: { pending: { increment: days } },
      });
    }

    return request;
  }

  // Without this, a request in a year nobody provisioned (e.g. next January) would bypass the balance check entirely.
  private async findOrProvisionBalance(employeeId: string, leaveType: LeaveType, year: number) {
    const key = { employeeId_leaveType_year: { employeeId, leaveType, year } };
    const existing = await this.prisma.leaveBalance.findUnique({ where: key });
    const total = DEFAULT_ENTITLEMENT[leaveType];
    if (existing || total === undefined) return existing;
    return this.prisma.leaveBalance.upsert({
      where: key,
      create: { employeeId, leaveType, year, total },
      update: {},
    });
  }

  // Conditional PENDING -> target transition so concurrent/double clicks can't
  // double-count balances or flip an already-decided request.
  private async decide(requestId: string, user: JwtPayload, status: 'APPROVED' | 'REJECTED') {
    const isPrivileged = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(user.role);
    if (!isPrivileged) throw new ForbiddenException('Insufficient permissions');

    const existing = await this.prisma.leaveRequest.findFirst({
      where: { id: requestId, employee: { orgId: user.orgId } },
      select: { id: true, employeeId: true, status: true },
    });
    if (!existing) throw new NotFoundException('Leave request not found');
    if (existing.employeeId === user.employeeId && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You cannot approve or reject your own leave request');
    }

    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.leaveRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: { status, approvedBy: user.sub, approvedAt: new Date() },
      });
      if (count === 0) throw new ConflictException(`Leave request is already ${existing.status.toLowerCase()}`);

      const request = await tx.leaveRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.leaveBalance.updateMany({
        where: {
          employeeId: request.employeeId,
          leaveType: request.leaveType,
          year: request.startDate.getFullYear(),
        },
        data: status === 'APPROVED'
          ? { used: { increment: request.days }, pending: { decrement: request.days } }
          : { pending: { decrement: request.days } },
      });
      return request;
    });
  }

  async approveLeave(requestId: string, user: JwtPayload) {
    const request = await this.decide(requestId, user, 'APPROVED');

    const start = new Date(request.startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(request.endDate);
    end.setHours(0, 0, 0, 0);

    const leaveDates: Date[] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      leaveDates.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const existing = await this.prisma.attendanceRecord.findMany({
      where: {
        employeeId: request.employeeId,
        date: { gte: start, lte: end },
      },
      select: { id: true, date: true, status: true, checkIn: true, checkOut: true },
    });

    const existingByIsoDate = new Map(
      existing.map((row) => [row.date.toISOString().split('T')[0], row]),
    );

    const createRows = leaveDates
      .filter((day) => !existingByIsoDate.has(day.toISOString().split('T')[0]))
      .map((day) => ({
        employeeId: request.employeeId,
        date: day,
        status: 'ON_LEAVE' as const,
      }));

    if (createRows.length > 0) {
      await this.prisma.attendanceRecord.createMany({
        data: createRows,
        skipDuplicates: true,
      });
    }

    const updatableIds = existing
      .filter((row) => row.status !== 'ON_LEAVE' && !row.checkIn && !row.checkOut)
      .map((row) => row.id);

    if (updatableIds.length > 0) {
      await this.prisma.attendanceRecord.updateMany({
        where: { id: { in: updatableIds } },
        data: { status: 'ON_LEAVE' },
      });
    }

    return request;
  }

  async rejectLeave(requestId: string, user: JwtPayload) {
    return this.decide(requestId, user, 'REJECTED');
  }

  async cancelLeave(requestId: string, user: JwtPayload) {
    if (!user.employeeId) throw new ForbiddenException('No employee profile');

    const request = await this.prisma.leaveRequest.findFirst({
      where: { id: requestId, employeeId: user.employeeId },
    });

    if (!request) throw new ForbiddenException('Request not found or not yours');
    if (request.status !== 'PENDING') {
      throw new BadRequestException('Only pending requests can be cancelled');
    }

    await this.prisma.leaveRequest.update({
      where: { id: requestId },
      data: { status: 'CANCELLED' },
    });

    await this.prisma.leaveBalance.updateMany({
      where: {
        employeeId: user.employeeId,
        leaveType: request.leaveType,
        year: request.startDate.getFullYear(),
      },
      data: { pending: { decrement: request.days } },
    });

    return { success: true };
  }

  async getSummary(user: JwtPayload) {
    const isHr = ['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role);

    const [pending, approved, rejected] = isHr
      ? await Promise.all([
        this.prisma.leaveRequest.count({ where: { employee: { orgId: user.orgId }, status: 'PENDING' } }),
        this.prisma.leaveRequest.count({ where: { employee: { orgId: user.orgId }, status: 'APPROVED' } }),
        this.prisma.leaveRequest.count({ where: { employee: { orgId: user.orgId }, status: 'REJECTED' } }),
      ])
      : await Promise.all([
        this.prisma.leaveRequest.count({ where: { employeeId: user.employeeId ?? undefined, status: 'PENDING' } }),
        this.prisma.leaveRequest.count({ where: { employeeId: user.employeeId ?? undefined, status: 'APPROVED' } }),
        this.prisma.leaveRequest.count({ where: { employeeId: user.employeeId ?? undefined, status: 'REJECTED' } }),
      ]);

    return {
      pendingCount: pending,
      approvedCount: approved,
      rejectedCount: rejected,
      totalCount: pending + approved + rejected,
    };
  }
}
