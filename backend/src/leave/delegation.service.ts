import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, isDayKey, toDate, toKey, todayIn } from './leave-dates';
import type { CreateDelegationDto } from './dto/approval-chain.dto';

const APPROVER_ROLES: UserRole[] = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];
const MAX_DAYS = 365;
const isAdmin = (role: UserRole) => role === 'HR_ADMIN' || role === 'SUPER_ADMIN';

export type Handover = { fromUserId: string; toUserId: string; createdBy: string };

@Injectable()
export class DelegationService {
  constructor(private readonly prisma: PrismaService, private readonly plans: PlanService, private readonly audit: AuditService) {}

  private async today(orgId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
    return todayIn(org?.timezone ?? 'Asia/Kolkata');
  }

  /** Handovers in force today, optionally only those to one person. Empty below PRO: delegation is a PRO feature. */
  async active(orgId: string, toUserId?: string): Promise<Handover[]> {
    if (!(await this.plans.hasPlan(orgId, 'PRO'))) return [];
    const today = toDate(await this.today(orgId));
    return this.prisma.delegation.findMany({
      where: { orgId, cancelledAt: null, startDate: { lte: today }, endDate: { gte: today }, ...(toUserId && { toUserId }) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { fromUserId: true, toUserId: true, createdBy: true },
    });
  }

  /** Approvers plus their stand-ins, minus the requester (who can never decide their own request). */
  static withStandIns(approvers: string[], handovers: Handover[], requesterUserId: string | null) {
    const out = new Set(approvers);
    for (const h of handovers) {
      // A requester can't route their own request to someone they picked.
      if (approvers.includes(h.fromUserId) && h.toUserId !== requesterUserId && h.createdBy !== requesterUserId) out.add(h.toUserId);
    }
    if (requesterUserId) out.delete(requesterUserId);
    return [...out];
  }

  /** The approver this user stands in for among `approvers`, if they are not one themselves. */
  static coveringFor(userId: string, approvers: string[], handovers: Handover[]) {
    if (approvers.includes(userId)) return null;
    return handovers.find((h) => h.toUserId === userId && approvers.includes(h.fromUserId))?.fromUserId ?? null;
  }

  private async people(orgId: string, ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { orgId, id: { in: [...new Set(ids)] } },
      select: { id: true, email: true, role: true, isActive: true, employee: { select: { firstName: true, lastName: true } } },
    });
    return new Map(users.map((u) => [u.id, { ...u, name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email }]));
  }

  async list(user: JwtPayload) {
    const rows = await this.prisma.delegation.findMany({
      where: { orgId: user.orgId, ...(isAdmin(user.role) ? {} : { OR: [{ fromUserId: user.sub }, { toUserId: user.sub }] }) },
      orderBy: [{ cancelledAt: 'asc' }, { startDate: 'desc' }],
      take: 200,
    });
    const names = await this.people(user.orgId, rows.flatMap((r) => [r.fromUserId, r.toUserId]));
    const today = await this.today(user.orgId);
    return rows.map((r) => ({
      id: r.id,
      from: { id: r.fromUserId, name: names.get(r.fromUserId)?.name ?? 'Unknown' },
      to: { id: r.toUserId, name: names.get(r.toUserId)?.name ?? 'Unknown' },
      startDate: toKey(r.startDate),
      endDate: toKey(r.endDate),
      note: r.note,
      state: r.cancelledAt ? 'cancelled' : toKey(r.endDate) < today ? 'ended' : toKey(r.startDate) > today ? 'upcoming' : 'active',
      canCancel: !r.cancelledAt && toKey(r.endDate) >= today && (r.fromUserId === user.sub || r.createdBy === user.sub || isAdmin(user.role)),
    }));
  }

  async create(dto: CreateDelegationDto, user: JwtPayload, ip: string) {
    const fromUserId = dto.fromUserId ?? user.sub;
    if (fromUserId !== user.sub && !isAdmin(user.role)) throw new ForbiddenException("Only HR can hand over someone else's approvals");
    if (fromUserId === dto.toUserId) throw new BadRequestException("Pick someone else as the stand-in");
    if (!isDayKey(dto.startDate) || !isDayKey(dto.endDate) || dto.endDate < dto.startDate) throw new BadRequestException('Choose a valid date range');
    const today = await this.today(user.orgId);
    if (dto.endDate < today) throw new BadRequestException('The handover must end today or later');
    const start = dto.startDate < today ? today : dto.startDate;
    if (dto.endDate > addDays(start, MAX_DAYS - 1)) throw new BadRequestException(`A handover can last at most ${MAX_DAYS} days`);

    const people = await this.people(user.orgId, [fromUserId, dto.toUserId]);
    const from = people.get(fromUserId);
    const to = people.get(dto.toUserId);
    if (!from?.isActive || !to?.isActive) throw new NotFoundException('Both people must be active members of your organization');
    if (!APPROVER_ROLES.includes(from.role)) throw new BadRequestException(`${from.name} doesn't approve anything to hand over`);
    if (!APPROVER_ROLES.includes(to.role)) throw new BadRequestException('The stand-in must be a manager or admin');
    if (isAdmin(from.role) && !isAdmin(user.role)) throw new ForbiddenException("Only an admin can hand over an admin's approvals");

    const clash = await this.prisma.delegation.count({
      where: { orgId: user.orgId, fromUserId, cancelledAt: null, startDate: { lte: toDate(dto.endDate) }, endDate: { gte: toDate(start) } },
    });
    if (clash) throw new ConflictException(`${from.name} already has a handover in those dates. Cancel that handover first.`);

    const row = await this.prisma.delegation.create({
      data: { orgId: user.orgId, fromUserId, toUserId: dto.toUserId, startDate: toDate(start), endDate: toDate(dto.endDate), note: dto.note?.trim() || null, createdBy: user.sub },
    });
    await this.audit.log(user, { action: 'leave.delegation_created', resource: `Handover ${from.name} → ${to.name}`, details: `${start} to ${dto.endDate}`, ipAddress: ip });
    return { id: row.id, startDate: start, endDate: dto.endDate };
  }

  async cancel(id: string, user: JwtPayload, ip: string) {
    const row = await this.prisma.delegation.findFirst({ where: { id, orgId: user.orgId, cancelledAt: null } });
    if (!row) throw new NotFoundException('Handover not found');
    if (row.fromUserId !== user.sub && row.createdBy !== user.sub && !isAdmin(user.role)) throw new ForbiddenException("You can't cancel this handover");
    await this.prisma.delegation.update({ where: { id }, data: { cancelledAt: new Date(), cancelledBy: user.sub } });
    await this.audit.log(user, { action: 'leave.delegation_cancelled', resource: 'Approval handover', details: id, ipAddress: ip });
    return { success: true };
  }
}
