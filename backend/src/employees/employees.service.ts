import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import { LeaveBalanceService } from '../leave/leave-balance.service';
import * as bcrypt from 'bcryptjs';
import { generateTempPassword } from '../common/utils/temp-password';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateEmployeeDto } from './dto/create-employee.dto';
import type { UpdateEmployeeDto } from './dto/update-employee.dto';

@Injectable()
export class EmployeesService {
  constructor(
    private prisma: PrismaService,
    private sessions: SessionStateService,
    private leaveBalances: LeaveBalanceService,
  ) {}

  async findAll(user: JwtPayload) {
    const rows = await this.prisma.employee.findMany({
      where: { orgId: user.orgId, isActive: true },
      include: { department: { select: { name: true } } },
      orderBy: { firstName: 'asc' },
    });

    return rows.map((e) => ({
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
    }));
  }

  async findOne(id: string, user: JwtPayload) {
    const emp = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      include: {
        department: { select: { id: true, name: true, color: true } },
        manager: { select: { firstName: true, lastName: true, title: true } },
        goals: { where: { status: { not: 'COMPLETED' } }, take: 5 },
      },
    });

    if (!emp) throw new NotFoundException('Employee not found');

    // Compensation, leave and goals are private to the employee, their manager and HR.
    const canSeePrivate =
      user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN' ||
      emp.id === user.employeeId || (!!user.employeeId && emp.managerId === user.employeeId);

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
      avatarUrl: emp.avatarUrl,
      isActive: emp.isActive,
      departmentId: emp.departmentId,
      department: emp.department,
      manager: emp.manager,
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
    return rows;
  }

  async getDepartments(user: JwtPayload) {
    return this.prisma.department.findMany({
      where: { orgId: user.orgId },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateEmployeeDto, user: JwtPayload) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new BadRequestException('A user with this email already exists');

    const tempPassword = generateTempPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    const newUser = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        mustChangePassword: true,
        role: dto.role ?? 'EMPLOYEE',
        orgId: user.orgId,
      },
    });

    const count = await this.prisma.employee.count({ where: { orgId: user.orgId } });
    const employeeCode = `EMP-${String(count + 1).padStart(4, '0')}`;

    const employee = await this.prisma.employee.create({
      data: {
        userId: newUser.id,
        orgId: user.orgId,
        employeeCode,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email,
        phone: dto.phone,
        title: dto.title,
        departmentId: dto.departmentId,
        employmentType: dto.employmentType ?? 'Full-time',
        startDate: new Date(dto.startDate),
        salary: dto.salary,
      },
    });

    return { ...employee, salary: Number(employee.salary), tempPassword };
  }

  async update(id: string, dto: UpdateEmployeeDto, user: JwtPayload) {
    const employee = await this.prisma.employee.findFirst({ where: { id, orgId: user.orgId } });
    if (!employee) throw new NotFoundException('Employee not found');

    const updated = await this.prisma.employee.update({
      where: { id },
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone ?? null,
        title: dto.title,
        departmentId: dto.departmentId ?? null,
        employmentType: dto.employmentType ?? 'Full-time',
        salary: dto.salary,
      },
    });
    return { ...updated, salary: Number(updated.salary) };
  }

  async resetPassword(id: string, user: JwtPayload) {
    const employee = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      include: { user: { select: { role: true, isActive: true } } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.id === user.employeeId) {
      throw new BadRequestException('Use "Change password" to update your own password');
    }
    if (!employee.user.isActive) throw new BadRequestException('This account is deactivated');
    if (employee.user.role === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super admin can reset this account');
    }

    const tempPassword = generateTempPassword();
    await this.prisma.user.update({
      where: { id: employee.userId },
      data: {
        passwordHash: await bcrypt.hash(tempPassword, 12),
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        tokenVersion: { increment: 1 },
      },
    });
    this.sessions.invalidate(employee.userId);
    return { email: employee.email, tempPassword };
  }

  async deactivate(id: string, user: JwtPayload) {
    const employee = await this.prisma.employee.findFirst({ where: { id, orgId: user.orgId } });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.id === user.employeeId) {
      throw new BadRequestException('Cannot deactivate your own account');
    }

    await this.prisma.employee.update({ where: { id }, data: { isActive: false } });
    await this.prisma.user.update({ where: { id: employee.userId }, data: { isActive: false } });
    this.sessions.invalidate(employee.userId);

    return { success: true };
  }
}
