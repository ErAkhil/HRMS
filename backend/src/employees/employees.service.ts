import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isOwnerAccount } from '../auth/owner-account';
import { LeaveBalanceService } from '../leave/leave-balance.service';
import { paging, type Page } from '../common/utils/paging';
import { addDays, toDate, todayIn } from '../leave/leave-dates';
import { PLAN_RANK } from '../plan/plan.service';
import { MANAGER } from './manager-check';
import { hiddenFromDirectory } from './directory-visibility';
import { withoutHidden } from './directory-visibility.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { ListEmployeesDto } from './dto/list-employees.dto';

const isHrRole = (user: JwtPayload) => user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

const BY_NAME = [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }] satisfies Prisma.EmployeeOrderByWithRelationInput[];

/** Every word must appear in the name, title or email, so "sarah mit" finds Sarah Mitchell. */
function matching(search = ''): Prisma.EmployeeWhereInput[] {
  return search.split(/\s+/).filter(Boolean).map((word) => {
    const contains = { contains: word, mode: 'insensitive' as const };
    return { OR: [{ firstName: contains }, { lastName: contains }, { title: contains }, { email: contains }] };
  });
}

@Injectable()
export class EmployeesService {
  constructor(
    private prisma: PrismaService,
    private leaveBalances: LeaveBalanceService,
  ) {}

  async findAll(user: JwtPayload, query: ListEmployeesDto = {}) {
    const { page, pageSize, window } = paging(query);
    const hidden = await hiddenFromDirectory(this.prisma, user);
    const where: Prisma.EmployeeWhereInput = {
      orgId: user.orgId,
      isActive: true,
      ...(hidden.length > 0 && { id: { notIn: hidden } }),
      ...(query.departmentId && { departmentId: query.departmentId }),
      AND: matching(query.search),
    };
    const [rows, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        include: { department: { select: { name: true } }, manager: { select: MANAGER }, user: { select: { role: true } } },
        orderBy: query.sort === 'newest' ? [{ startDate: 'desc' }, ...BY_NAME] : BY_NAME,
        ...window,
      }),
      this.prisma.employee.count({ where }),
    ]);

    const items = rows.map((e) => ({
      id: e.id,
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.email,
      phone: e.phone,
      title: e.title,
      employeeCode: e.employeeCode,
      employmentType: e.employmentType,
      avatarUrl: e.avatarUrl,
      isActive: e.isActive,
      startDate: e.startDate.toISOString(),
      department: e.department,
      // A manager who is hidden from this viewer isn't named either.
      manager: e.manager && !hidden.includes(e.manager.id) ? e.manager : null,
      // Pickers warn when a chosen manager can't approve anything; only HR sees login roles.
      role: isHrRole(user) ? (e.user?.role ?? null) : null,
    }));
    return { items, total, page, pageSize } satisfies Page<(typeof items)[number]>;
  }

  /** Headcounts for the whole company, whatever page or filter the list shows. */
  async getOverview(user: JwtPayload) {
    const where = { orgId: user.orgId, isActive: true };
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { timezone: true, plan: true } });
    const todayKey = todayIn(org.timezone);
    const today = toDate(todayKey);
    const hasRecruitment = PLAN_RANK[org.plan] >= PLAN_RANK.PRO_PLUS;
    const [byDepartment, byType, departments, onLeaveToday, joinedLast30Days, inactive, openPositions] = await Promise.all([
      this.prisma.employee.groupBy({ by: ['departmentId'], where, _count: { _all: true } }),
      this.prisma.employee.groupBy({ by: ['employmentType'], where, _count: { _all: true } }),
      this.prisma.department.findMany({ where: { orgId: user.orgId }, select: { id: true, name: true } }),
      this.prisma.employee.count({
        where: { ...where, leaveRequests: { some: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today } } } },
      }),
      this.prisma.employee.count({ where: { ...where, startDate: { gt: toDate(addDays(todayKey, -30)), lt: toDate(addDays(todayKey, 1)) } } }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: false } }),
      hasRecruitment ? this.prisma.jobPosting.count({ where: { orgId: user.orgId, isActive: true } }) : Promise.resolve(null),
    ]);
    const names = new Map(departments.map((d) => [d.id, d.name]));
    return {
      total: byType.reduce((sum, row) => sum + row._count._all, 0),
      onLeaveToday,
      joinedLast30Days,
      inactive,
      /** Null when the plan has no recruitment. */
      openPositions,
      departments: byDepartment
        .map((row) => ({ name: (row.departmentId && names.get(row.departmentId)) || null, count: row._count._all }))
        .sort((a, b) => b.count - a.count),
      employmentTypes: byType.map((row) => ({ name: row.employmentType, count: row._count._all })),
    };
  }

  async findOne(id: string, user: JwtPayload) {
    const emp = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      include: {
        department: { select: { id: true, name: true, color: true } },
        manager: { select: { ...MANAGER, title: true } },
        goals: { where: { status: { not: 'COMPLETED' } }, take: 5 },
        user: { select: { role: true, email: true } },
        officeLocation: { select: { id: true, name: true } },
      },
    });

    if (!emp) throw new NotFoundException('Employee not found');
    // Someone hidden from the directory is not found by a viewer who may not see them, nor named as a manager.
    const hidden = await hiddenFromDirectory(this.prisma, user);
    if (hidden.includes(emp.id)) throw new NotFoundException('Employee not found');

    const isHr = isHrRole(user);
    // Compensation, leave and goals are private to the employee, their manager and HR.
    const canSeePrivate =
      isHr ||
      emp.id === user.employeeId || (!!user.employeeId && emp.managerId === user.employeeId);
    // Tax ids are for the person and HR only, not their manager.
    const canSeeTaxIds = isHr || emp.id === user.employeeId;

    const activeReports = isHr ? await this.prisma.employee.count({ where: { orgId: user.orgId, managerId: emp.id, isActive: true } }) : 0;
    const balances = canSeePrivate
      ? (await this.leaveBalances.forEmployee(emp.id, user.orgId, new Date().getUTCFullYear())).filter((b) => !b.unlimited)
      : [];

    return {
      id: emp.id,
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      phone: emp.phone,
      title: emp.title,
      employeeCode: emp.employeeCode,
      employmentType: emp.employmentType,
      startDate: emp.startDate.toISOString(),
      salary: canSeePrivate ? Number(emp.salary) : null,
      pan: canSeeTaxIds ? emp.pan : null,
      uan: canSeeTaxIds ? emp.uan : null,
      esiNumber: canSeeTaxIds ? emp.esiNumber : null,
      officeLocation: emp.officeLocation,
      avatarUrl: emp.avatarUrl,
      isActive: emp.isActive,
      isOwner: isOwnerAccount(emp.user),
      role: isHr ? emp.user.role : null,
      departmentId: emp.departmentId,
      department: emp.department,
      manager: emp.manager && !hidden.includes(emp.manager.id) ? emp.manager : null,
      activeReports,
      leaveBalances: balances.map((b) => ({
        id: b.leaveType,
        leaveType: b.leaveType,
        label: b.label,
        total: b.allowance ?? 0,
        used: b.used,
        pending: b.pending,
        remaining: b.remaining ?? 0,
        year: b.year,
      })),
      goals: (canSeePrivate ? emp.goals : []).map((g) => ({
        id: g.id,
        title: g.title,
        status: g.status,
        dueDate: g.dueDate?.toISOString() ?? null,
      })),
    };
  }

  async getMyProfile(user: JwtPayload) {
    if (!user.employeeId) return null;

    const [emp, goalsDone, tasksDone, coursesCount, certsCount] = await Promise.all([
      this.prisma.employee.findUnique({
        where: { id: user.employeeId },
        include: { department: { select: { name: true } } },
      }),
      this.prisma.goal.count({ where: { employeeId: user.employeeId, status: 'COMPLETED' } }),
      this.prisma.task.count({ where: { assigneeId: user.employeeId, status: 'DONE' } }),
      this.prisma.courseEnrollment.count({ where: { employeeId: user.employeeId } }),
      this.prisma.employeeCertification.count({ where: { employeeId: user.employeeId } }),
    ]);

    if (!emp) return null;

    return {
      id: emp.id,
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      title: emp.title,
      department: emp.department?.name ?? null,
      avatarUrl: emp.avatarUrl ?? null,
      startDate: emp.startDate.toISOString(),
      employmentType: emp.employmentType,
      goalsDone,
      tasksDone,
      coursesCount,
      certsCount,
    };
  }

  async getOrgChart(user: JwtPayload) {
    const rows = await this.prisma.employee.findMany({
      where: { orgId: user.orgId, isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        title: true,
        avatarUrl: true,
        managerId: true,
        department: { select: { name: true } },
      },
      orderBy: [{ managerId: 'asc' }, { firstName: 'asc' }],
    });
    return withoutHidden(rows, await hiddenFromDirectory(this.prisma, user));
  }

  async getDepartments(user: JwtPayload) {
    return this.prisma.department.findMany({
      where: { orgId: user.orgId },
      orderBy: { name: 'asc' },
    });
  }
}
