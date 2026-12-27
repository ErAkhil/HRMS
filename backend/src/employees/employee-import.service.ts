import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { hash } from '../common/utils/password-hash';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SeatLimitService } from '../plan/seat-limit.service';
import { canAddSeats, seatState } from '../plan/seat-limits.logic';
import { seatWarning } from './seat-warning';
import { refuseOwnerEmail } from '../auth/owner-account';
import { ACTIVE_ADMIN } from '../organizations/org-admin.service';
import { createEmployeeAccount } from './employee-account';
import { lockDepartmentNames } from '../departments/department-names';
import { employeeCodeNumber, formatEmployeeCode, nextEmployeeCode } from './employee-code';
import { checkImport, type ImportContext, type ImportRow } from './employee-import.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { todayIn } from '../leave/leave-dates';
import type { ImportEmployeesDto } from './dto/import-employees.dto';

type Db = Prisma.TransactionClient | PrismaService;

// 2,000 people are about 4,000 inserts in one transaction, far past Prisma's 5 second default.
const COMMIT_TIMEOUT_MS = 180_000;

function isOwnerEmail(email: string) {
  try {
    refuseOwnerEmail(email);
    return false;
  } catch {
    return true;
  }
}

const emailsOf = (values: (string | undefined)[]) =>
  [...new Set(values.map((v) => (v ?? '').trim().toLowerCase()).filter(Boolean))];

/** Adds many new people from a file: checks every row first, then creates all of them or none. */
@Injectable()
export class EmployeeImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly seats: SeatLimitService,
  ) {}

  async preview(dto: ImportEmployeesDto, user: JwtPayload) {
    const orgId = await this.targetOrg(this.prisma, dto.orgId, user, false);
    const { results, newDepartments, summary } = checkImport(dto.rows, await this.context(this.prisma, orgId, dto.rows));
    const now = await this.seats.getState(orgId);
    const after = seatState(now.used + summary.rows, now.plan);
    // Shown before the import, so nobody fixes 2,000 rows only to be refused for seats at the end.
    const seats = { ...now, adding: summary.rows, blocked: !canAddSeats(now.used, summary.rows, now.plan), warn: after.warn || after.overLimit };
    return { results, newDepartments, summary, seats };
  }

  async commit(dto: ImportEmployeesDto, user: JwtPayload, ipAddress?: string) {
    // Nobody knows this password; each person sets their own from the invitation the next phase will send.
    const passwordHash = await hash(randomBytes(32).toString('base64url'), 12);

    const { orgId, created, departmentsCreated, userIds, seats } = await this.prisma.$transaction(async (tx) => {
      const orgId = await this.targetOrg(tx, dto.orgId, user, true);
      // Every row is created or none, so the whole file counts; the target company's seats, also for a super admin.
      const seats = await this.seats.assertCanAdd(orgId, dto.rows.length, tx);
      // The same lock as manager changes, so nobody reshuffles the managers this file points at meanwhile.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'managers:' + orgId}))`;
      // Departments the file adds are checked against the names of the moment, whatever their case.
      await lockDepartmentNames(tx, orgId);
      const ctx = await this.context(tx, orgId, dto.rows);
      const check = checkImport(dto.rows, ctx);
      if (check.summary.invalid) {
        throw new BadRequestException(`${check.summary.invalid} of ${check.summary.rows} rows have errors. Check the file again and fix them`);
      }

      const departmentIds = new Map(ctx.departments);
      for (const name of check.newDepartments) {
        const department = await tx.department.create({ data: { name, orgId }, select: { id: true } });
        departmentIds.set(name.toLowerCase(), department.id);
      }
      const employeeIds = new Map(ctx.activeEmployees);
      let code = employeeCodeNumber(await nextEmployeeCode(tx, orgId));
      const userIds: string[] = [];
      for (const row of check.ordered) {
        const employee = await createEmployeeAccount(tx, orgId, {
          email: row.email, passwordHash, role: row.role,
          firstName: row.firstName, lastName: row.lastName, phone: row.phone, title: row.title,
          departmentId: row.department ? departmentIds.get(row.department.toLowerCase()) : null,
          startDate: new Date(row.joinDate), salary: row.salary, changedById: user.sub,
          managerId: row.managerEmail ? employeeIds.get(row.managerEmail) : null,
        }, formatEmployeeCode(code++));
        employeeIds.set(row.email, employee.id);
        userIds.push(employee.userId);
      }
      return { orgId, created: check.ordered.length, departmentsCreated: check.newDepartments.length, userIds, seats };
    }, { timeout: COMMIT_TIMEOUT_MS, maxWait: 10_000 });

    const elsewhere = orgId === user.orgId ? '' : ` into company ${orgId}, which had no admin`;
    await this.audit.log(user, {
      action: 'employee.imported',
      resource: `Organization ${orgId}`,
      details: `Imported ${created} employees from a file${elsewhere}; created ${departmentsCreated} departments`,
      ipAddress,
    });
    return { created, departmentsCreated, needInvitation: created, userIds, seatWarning: seatWarning(seats) };
  }

  /**
   * Whose company the people go into. Everyone imports into their own; a super admin may also set up a company
   * that has no active admin, the same exception as appointing its first admin in organizations/.
   */
  private async targetOrg(db: Db, orgId: string | undefined, user: JwtPayload, lock: boolean) {
    if (!orgId || orgId === user.orgId) return user.orgId;
    if (user.role !== 'SUPER_ADMIN') throw new ForbiddenException('You can only import people into your own company');
    const found = lock
      ? (await db.$queryRaw<{ id: string }[]>`SELECT id FROM organizations WHERE id = ${orgId} FOR UPDATE`).length > 0
      : !!(await db.organization.findUnique({ where: { id: orgId }, select: { id: true } }));
    if (!found) throw new NotFoundException('Organization not found');
    if (await db.user.count({ where: { ...ACTIVE_ADMIN, orgId } })) {
      throw new ConflictException('This company has an active HR admin, who manages its people');
    }
    return orgId;
  }

  private async context(db: Db, orgId: string, rows: readonly ImportRow[]): Promise<ImportContext> {
    const [taken, managers, departments, org] = await Promise.all([
      db.user.findMany({ where: { email: { in: emailsOf(rows.map((r) => r.email)) } }, select: { email: true } }),
      db.employee.findMany({
        where: { orgId, isActive: true, email: { in: emailsOf(rows.map((r) => r.managerEmail)), mode: 'insensitive' } },
        select: { id: true, email: true },
      }),
      db.department.findMany({ where: { orgId }, select: { id: true, name: true } }),
      db.organization.findUnique({ where: { id: orgId }, select: { timezone: true } }),
    ]);
    return {
      takenEmails: new Set(taken.map((u) => u.email.toLowerCase())),
      activeEmployees: new Map(managers.map((e) => [e.email.toLowerCase(), e.id])),
      departments: new Map(departments.map((d) => [d.name.toLowerCase(), d.id])),
      isOwnerEmail,
      // The company's day, as for a manual add: a blank join date means today there, not in UTC.
      today: todayIn(org?.timezone ?? 'Asia/Kolkata'),
    };
  }
}
