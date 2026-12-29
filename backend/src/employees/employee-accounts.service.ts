import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { OWNER_PROTECTED, isOwnerAccount, refuseOwnerEmail } from '../auth/owner-account';
import { SessionStateService } from '../auth/session-state.service';
import { closeOpenLinks } from '../auth/open-links';
import { AuditService } from '../audit/audit.service';
import { SeatLimitService } from '../plan/seat-limit.service';
import { seatWarning } from './seat-warning';
import { generateTempPassword } from '../common/utils/temp-password';
import { nextEmployeeCode } from './employee-code';
import { createEmployeeAccount } from './employee-account';
import { MANAGER, checkManager, fullName } from './manager-check';
import { reassignReports, reassignmentAudit } from './reassign-reports';
import { closeOpenRequests, closedRequestsDetails } from './close-open-requests';
import { editRefusal, salaryChangeDetails, startDateRefusal } from './employee-edit.logic';
import { clearDepartmentHeads } from './department-heads';
import { lastDayOnDeactivation } from './leaving.logic';
import { toKey, todayIn } from '../leave/leave-dates';
import { defaultSalaryDay, salaryDayRefusal, salaryOn } from './salary-history.logic';
import { loadRevisions, recordSalary } from './salary-revisions';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateEmployeeDto } from './dto/create-employee.dto';
import type { UpdateEmployeeDto } from './dto/update-employee.dto';
import type { DeactivateEmployeeDto } from './dto/deactivate-employee.dto';

const CREATE_ATTEMPTS = 3;

/** Adding, editing and switching off people's accounts. */
@Injectable()
export class EmployeeAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionStateService,
    private readonly audit: AuditService,
    private readonly seats: SeatLimitService,
  ) {}

  async create(dto: CreateEmployeeDto, user: JwtPayload, ipAddress?: string) {
    if (dto.role === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a platform super admin can create a super admin');
    }
    const email = dto.email.trim().toLowerCase();
    refuseOwnerEmail(email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new BadRequestException('A user with this email already exists');
    await this.assertDepartmentInOrg(dto.departmentId, user);
    const startRefusal = startDateRefusal(dto.startDate, await this.todayOf(user.orgId));
    if (startRefusal) throw new BadRequestException(startRefusal);

    const tempPassword = generateTempPassword();
    const passwordHash = await hash(tempPassword, 12);

    // Two hires saved at once can pick the same employee code; the loser rolls back and takes the next one.
    for (let attempt = 1; attempt <= CREATE_ATTEMPTS; attempt++) {
      try {
        const { employee, manager, seats } = await this.insertUserAndEmployee(dto, email, passwordHash, user);
        if (manager) await this.logManagerChange(user, employee, `Reports to ${fullName(manager)}`, ipAddress);
        return { ...employee, salary: Number(employee.salary), tempPassword, seatWarning: seatWarning(seats) };
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
        const emailTaken = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
        if (emailTaken) throw new BadRequestException('A user with this email already exists');
      }
    }
    throw new ConflictException('Could not assign an employee code. Please try again');
  }

  private insertUserAndEmployee(dto: CreateEmployeeDto, email: string, passwordHash: string, user: JwtPayload) {
    const { orgId } = user;
    return this.prisma.$transaction(async (tx) => {
      // The company row lock comes before the manager lock, in the same order as imports, so they can't deadlock.
      const seats = await this.seats.assertCanAdd(orgId, 1, tx);
      // A new hire has nobody below them yet, so only the manager itself needs checking.
      const manager = await checkManager(tx, orgId, [], dto.managerId ?? null);
      const employee = await createEmployeeAccount(tx, orgId, {
        email, passwordHash, role: dto.role ?? 'EMPLOYEE',
        firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone, title: dto.title,
        departmentId: dto.departmentId, employmentType: dto.employmentType,
        startDate: new Date(dto.startDate), salary: dto.salary, managerId: manager?.id ?? null, changedById: user.sub,
      }, await nextEmployeeCode(tx, orgId));
      return { employee, manager, seats };
    });
  }

  private async todayOf(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
    return todayIn(org?.timezone ?? 'Asia/Kolkata');
  }

  private logManagerChange(user: JwtPayload, employee: { firstName: string; lastName: string }, details: string, ipAddress?: string) {
    return this.audit.log(user, {
      action: 'employee.manager_changed',
      resource: `Employee: ${fullName(employee)}`,
      details,
      ipAddress,
    });
  }

  private async assertDepartmentInOrg(departmentId: string | null | undefined, user: JwtPayload) {
    if (departmentId == null) return;
    const department = await this.prisma.department.findFirst({
      where: { id: departmentId, orgId: user.orgId },
      select: { id: true },
    });
    if (!department) throw new BadRequestException('Department not found in your organization');
  }

  private async assertOfficeInOrg(officeLocationId: string | null | undefined, user: JwtPayload) {
    if (officeLocationId == null) return;
    const office = await this.prisma.officeLocation.findFirst({ where: { id: officeLocationId, orgId: user.orgId }, select: { id: true } });
    if (!office) throw new BadRequestException('Office not found in your organization');
  }

  async update(id: string, dto: UpdateEmployeeDto, user: JwtPayload, ipAddress?: string) {
    const employee = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      include: { user: { select: { role: true, email: true } }, manager: { select: MANAGER } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    if (isOwnerAccount(employee.user) && employee.id !== user.employeeId) throw new ForbiddenException(OWNER_PROTECTED);
    // A salary is set from a day: the change is compared with what applies on that day, not with today's pay.
    const today = await this.todayOf(user.orgId);
    const startDate = toKey(employee.startDate);
    const salaryDay = dto.salaryEffectiveFrom ?? defaultSalaryDay(today, startDate);
    const dayRefusal = salaryDayRefusal(salaryDay, startDate, today);
    if (dayRefusal) throw new BadRequestException(dayRefusal);
    const current = Number(employee.salary);
    const before = salaryOn(await loadRevisions(this.prisma, id), salaryDay, current);
    const changesPay = Math.round(dto.salary * 100) !== Math.round(before * 100);
    const ownPay = id === user.employeeId && changesPay;
    const soleAdmin = ownPay && !(await this.prisma.user.count({
      where: { orgId: user.orgId, isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] }, id: { not: user.sub } },
    }));
    const refusal = editRefusal({ id, managerId: employee.managerId, salary: before, role: employee.user.role }, user, dto, soleAdmin);
    if (refusal) throw new ForbiddenException(refusal);
    await this.assertDepartmentInOrg(dto.departmentId, user);
    await this.assertOfficeInOrg(dto.officeLocationId, user);
    const managerChanges = dto.managerId !== undefined && dto.managerId !== employee.managerId;
    const departmentId = dto.departmentId ?? null;

    const { updated, manager } = await this.prisma.$transaction(async (tx) => {
      const manager = managerChanges ? await checkManager(tx, user.orgId, [id], dto.managerId ?? null) : undefined;
      // Someone who moves to another department stops heading the one they left.
      if (departmentId !== employee.departmentId) {
        const left = departmentId ? { id: { not: departmentId } } : {};
        await tx.department.updateMany({ where: { orgId: user.orgId, headId: id, ...left }, data: { headId: null } });
      }
      const updated = await tx.employee.update({
        where: { id },
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone ?? null,
          title: dto.title,
          departmentId,
          employmentType: dto.employmentType ?? 'Full-time',
          ...(changesPay && {
            salary: await recordSalary(tx, {
              orgId: user.orgId, employeeId: id, annualSalary: dto.salary, effectiveFrom: salaryDay, changedById: user.sub,
            }, today, { salary: current, startDate }),
          }),
          ...(manager !== undefined && { managerId: manager?.id ?? null }),
          ...(dto.pan !== undefined && { pan: dto.pan }),
          ...(dto.uan !== undefined && { uan: dto.uan }),
          ...(dto.esiNumber !== undefined && { esiNumber: dto.esiNumber }),
          ...(dto.officeLocationId !== undefined && { officeLocationId: dto.officeLocationId }),
        },
      });
      return { updated, manager };
    });
    if (manager !== undefined) {
      await this.logManagerChange(user, updated, `Reports to ${fullName(manager)} (was ${fullName(employee.manager)})`, ipAddress);
    }
    const salaryChange = changesPay ? salaryChangeDetails(before, dto.salary, salaryDay === today ? undefined : salaryDay) : null;
    if (salaryChange) {
      await this.audit.log(user, { action: 'employee.salary_changed', resource: `Employee: ${fullName(updated)}`, details: salaryChange, ipAddress });
    }
    return { ...updated, salary: Number(updated.salary) };
  }

  async resetPassword(id: string, user: JwtPayload, ipAddress?: string) {
    const employee = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      include: { user: { select: { role: true, isActive: true, email: true } } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.id === user.employeeId) {
      throw new BadRequestException('Use "Change password" to update your own password');
    }
    if (isOwnerAccount(employee.user)) throw new ForbiddenException(OWNER_PROTECTED);
    if (!employee.user.isActive) throw new BadRequestException('This account is deactivated');
    if (employee.user.role === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super admin can reset this account');
    }

    const tempPassword = generateTempPassword();
    const passwordHash = await hash(tempPassword, 12);
    const now = new Date();
    // Open reset links and invitations would otherwise replace the temporary password.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: employee.userId },
        data: { passwordHash, mustChangePassword: true, passwordChangedAt: now, tokenVersion: { increment: 1 } },
      }),
      ...closeOpenLinks(this.prisma, employee.userId, now),
    ]);
    this.sessions.invalidate(employee.userId);
    await this.audit.log(user, {
      action: 'employee.password_reset',
      resource: `Employee: ${fullName(employee)}`,
      details: 'Issued a temporary password and signed them out everywhere',
      ipAddress,
    });
    return { email: employee.email, tempPassword };
  }

  /**
   * `reassignTo` moves every active report to that person and null leaves them without a manager; left out, the
   * default rule in reassignReports() decides. Either way in the same transaction as the deactivation.
   */
  async deactivate(id: string, user: JwtPayload, dto: DeactivateEmployeeDto = {}, ipAddress?: string) {
    const employee = await this.prisma.employee.findFirst({ where: { id, orgId: user.orgId }, include: { user: { select: { role: true, email: true } } } });
    if (!employee) throw new NotFoundException('Employee not found');
    if (isOwnerAccount(employee.user)) throw new ForbiddenException(OWNER_PROTECTED);
    if (employee.id === user.employeeId) {
      throw new BadRequestException('Cannot deactivate your own account');
    }
    if (employee.user.role === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a platform super admin can deactivate a super admin');
    }

    const { moved, closed } = await this.prisma.$transaction(async (tx) => {
      const closed = employee.isActive ? await closeOpenRequests(tx, user.orgId, [id], user.sub) : { leave: 0, claims: 0 };
      const moved = await reassignReports(tx, user.orgId, employee, dto.reassignTo);
      await clearDepartmentHeads(tx, user.orgId, [id]);
      const { timezone } = await tx.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { timezone: true } });
      // Someone switched off earlier left on another day, so today would be wrong for them.
      const lastDay = employee.isActive ? lastDayOnDeactivation(employee.endDate, todayIn(timezone)) : {};
      await tx.employee.update({ where: { id }, data: { isActive: false, ...lastDay } });
      // The new token version keeps sessions from before ended if they are switched back on.
      await tx.user.update({ where: { id: employee.userId }, data: { isActive: false, tokenVersion: { increment: 1 } } });
      return { moved, closed };
    });
    this.sessions.invalidate(employee.userId);
    if (moved) await this.audit.log(user, reassignmentAudit(moved, ipAddress));
    const closedText = closedRequestsDetails(closed);
    if (closedText) {
      await this.audit.log(user, { action: 'employee.requests_closed', resource: `Employee: ${fullName(employee)}`, details: closedText, ipAddress });
    }
    return { success: true, reassigned: moved?.reports.length ?? 0 };
  }
}
