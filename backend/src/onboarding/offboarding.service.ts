import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SessionStateService } from '../auth/session-state.service';
import { AuditService } from '../audit/audit.service';
import { reassignReports, reassignmentAudit, systemActor, type Reassignment } from '../employees/reassign-reports';
import { clearDepartmentHeads } from '../employees/department-heads';
import { closeOpenRequests, closedRequestsDetails } from '../employees/close-open-requests';
import { fullName } from '../employees/manager-check';
import { OWNER_ACCOUNT } from '../auth/owner-account';
import { addDays, todayIn, toDate, toKey } from '../leave/leave-dates';
import { lockLeaveOf } from '../leave/leave-attendance.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { offboardableEmployees } from './offboarding-scope';
import type { InitiateOffboardingDto } from './dto/initiate-offboarding.dto';
import { endsBeforeJoining } from './onboarding.logic';
import { exitIsDue } from './offboarding.logic';

export const ALREADY_LEAVING = 'This employee is already being offboarded';

/** Starting, cancelling and carrying out exits. */
@Injectable()
export class OffboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionStateService,
    private readonly audit: AuditService,
  ) {}

  async initiateOffboarding(dto: InitiateOffboardingDto, user: JwtPayload) {
    if (dto.employeeId === user.employeeId) throw new BadRequestException('You cannot offboard yourself');
    const scope = offboardableEmployees(user);
    if (!scope) throw new ForbiddenException();
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: dto.employeeId, isActive: true }] },
      select: { id: true, exitReason: true, startDate: true, firstName: true, lastName: true, org: { select: { timezone: true } } },
    });
    if (!employee) throw new NotFoundException('Active employee not found, or you are not allowed to offboard them');
    if (employee.exitReason) throw new BadRequestException(ALREADY_LEAVING);

    const lastDay = toDate(toKey(new Date(dto.lastWorkingDay)));
    if (endsBeforeJoining(lastDay, employee.startDate)) throw new BadRequestException('The last working day cannot be before the day they joined');
    const reason = dto.reason?.trim() || 'Resignation';
    await this.prisma.$transaction(async (tx) => {
      // Only one of two exits started at once may land; the other would overwrite its day and wipe its ticks.
      const { count } = await tx.employee.updateMany({
        where: { id: employee.id, orgId: user.orgId, isActive: true, exitReason: null },
        data: { endDate: lastDay, exitReason: reason },
      });
      if (!count) throw new BadRequestException(ALREADY_LEAVING);
      // An earlier exit that was cancelled may have left ticks behind.
      await tx.exitChecklist.deleteMany({ where: { employeeId: employee.id } });
    });
    await this.audit.log(user, {
      action: 'employee.offboarding_started',
      resource: `Employee: ${fullName(employee)}`,
      details: `Last working day ${toKey(lastDay)}, reason: ${reason}`,
    });
    // They keep access through their last working day in the company's time zone; the job deactivates later exits.
    if (exitIsDue(lastDay, todayIn(employee.org.timezone))) await this.deactivateEmployees([employee.id], user);
    return { success: true, assets: await this.heldAssets(employee.id, user.orgId) };
  }

  /** Withdraws a scheduled exit (a mistake, or a resignation taken back) while the person is still active. */
  async cancelOffboarding(employeeId: string, user: JwtPayload) {
    if (user.role !== 'HR_ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only HR can withdraw a scheduled exit. Managers can start one for their reports, but not undo it: ask HR.');
    }
    const scope = offboardableEmployees(user);
    if (!scope) throw new ForbiddenException();
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: employeeId, isActive: true, exitReason: { not: null } }] },
      select: { id: true, firstName: true, lastName: true, endDate: true, exitReason: true },
    });
    if (!employee) throw new NotFoundException('No scheduled exit found for an active employee you may offboard');
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.employee.updateMany({
        where: { id: employee.id, orgId: user.orgId, isActive: true, exitReason: { not: null } },
        data: { exitReason: null, endDate: null },
      });
      if (!count) throw new ConflictException('This exit changed in the meantime. Refresh and try again.');
      await tx.exitChecklist.deleteMany({ where: { employeeId: employee.id } });
    });
    await this.audit.log(user, {
      action: 'employee.offboarding_cancelled',
      resource: `Employee: ${fullName(employee)}`,
      details: `Cancelled the exit on ${employee.endDate ? toKey(employee.endDate) : 'no date'} (reason: ${employee.exitReason})`,
    });
    return { success: true };
  }

  /** Assets still assigned to someone, so HR knows what to collect before they go. */
  heldAssets(employeeId: string, orgId: string) {
    return this.prisma.asset.findMany({
      where: { orgId, assignedToId: employeeId, status: 'ASSIGNED' },
      select: { id: true, tag: true, name: true, category: true },
      orderBy: [{ tag: 'asc' }, { id: 'asc' }],
    });
  }

  /** Active people this user may offboard. */
  async getActiveEmployees(user: JwtPayload) {
    const scope = offboardableEmployees(user);
    if (!scope) return [];
    return this.prisma.employee.findMany({
      where: { AND: [scope, { isActive: true, exitReason: null }] },
      select: { id: true, firstName: true, lastName: true, title: true },
      orderBy: { firstName: 'asc' },
    });
  }

  /** Deactivates employees whose last working day has passed in their company's time zone, together with their login. */
  async deactivateExpiredExits(now = new Date()) {
    // No company's day is later than tomorrow in UTC, so this finds every possible exit; the time zone decides.
    const candidates = await this.prisma.employee.findMany({
      where: { isActive: true, exitReason: { not: null }, endDate: { lt: toDate(addDays(toKey(now), 1)) }, NOT: { user: OWNER_ACCOUNT } },
      select: { id: true, endDate: true, org: { select: { timezone: true } } },
    });
    const due = candidates.filter((e) => e.endDate && exitIsDue(e.endDate, todayIn(e.org.timezone, now)));
    return due.length ? this.deactivateEmployees(due.map((e) => e.id)) : 0;
  }

  /**
   * Switches people off together with their logins, but only those whose exit is still due when the transaction holds
   * their rows: an exit cancelled or moved meanwhile is left alone. Their open leave and claims are closed, and their
   * active reports move by the default rule in reassignReports(), all in the same transaction. `actor` is the person
   * who did it; the nightly job has none, so its audit entries name the scheduled job.
   */
  private async deactivateEmployees(ids: string[], actor?: JwtPayload) {
    if (!ids.length) return 0;
    const now = new Date();
    const { rows, moves, closed } = await this.prisma.$transaction(async (tx) => {
      // Leave locks first, the order the leave service takes them, then the people's rows.
      for (const id of [...new Set(ids)].sort()) await lockLeaveOf(tx, id);
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ANY(${ids}::text[]) FOR UPDATE`;
      const still = await tx.employee.findMany({
        where: { id: { in: ids }, isActive: true, exitReason: { not: null }, endDate: { not: null }, NOT: { user: OWNER_ACCOUNT } },
        select: { id: true, userId: true, orgId: true, firstName: true, lastName: true, managerId: true, endDate: true, org: { select: { timezone: true } } },
      });
      const rows = still.filter((r) => r.endDate && exitIsDue(r.endDate, todayIn(r.org.timezone, now)));
      const leaving = rows.map((r) => r.id);
      const moves: { orgId: string; move: Reassignment }[] = [];
      const closed: { orgId: string; name: string; text: string }[] = [];
      if (!rows.length) return { rows, moves, closed };
      for (const row of rows) {
        const lastDay = row.endDate ? toKey(row.endDate) : undefined;
        const text = closedRequestsDetails(await closeOpenRequests(tx, row.orgId, [row.id], actor?.sub ?? 'system', lastDay));
        if (text) closed.push({ orgId: row.orgId, name: fullName(row), text });
      }
      for (const row of rows) {
        const move = await reassignReports(tx, row.orgId, row, undefined, leaving);
        if (move) moves.push({ orgId: row.orgId, move });
        await clearDepartmentHeads(tx, row.orgId, [row.id]);
      }
      await tx.employee.updateMany({ where: { id: { in: leaving } }, data: { isActive: false } });
      await tx.user.updateMany({ where: { id: { in: rows.map((r) => r.userId) } }, data: { isActive: false, tokenVersion: { increment: 1 } } });
      return { rows, moves, closed };
    });
    if (!rows.length) return 0;
    this.sessions.invalidate(...rows.map((r) => r.userId));
    for (const { orgId, move } of moves) await this.audit.log(actor ?? systemActor(orgId), reassignmentAudit(move));
    for (const { orgId, name, text } of closed) {
      await this.audit.log(actor ?? systemActor(orgId), { action: 'employee.requests_closed', resource: `Employee: ${name}`, details: text });
    }
    return rows.length;
  }
}
