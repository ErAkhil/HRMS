import type { ClaimStatus, Prisma } from '@prisma/client';
import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { ClaimsQueryDto } from './dto/claims-query.dto';
import type { SubmitClaimDto } from './dto/submit-claim.dto';
import type { UpdateClaimDto } from './dto/update-claim.dto';
import { claimDateProblem, DUPLICATE_WINDOW_MS, LEAVER_PENDING } from './claims.logic';
import { orgTimeZone } from '../meetings/org-time-zone';
import { toDate, todayIn, toKey } from '../leave/leave-dates';

type StatusTotal = { status: ClaimStatus; count: number; amount: number };

/** Totals over every claim the caller can see, whatever the filters and page. */
function summarize(totals: StatusTotal[]) {
  const of = (status: ClaimStatus) => {
    const { count = 0, amount = 0 } = totals.find((t) => t.status === status) ?? {};
    return { count, amount };
  };
  return { pending: of('PENDING'), approved: of('APPROVED'), count: totals.reduce((sum, t) => sum + t.count, 0) };
}

@Injectable()
export class ReimbursementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getClaims(query: ClaimsQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const reachable = this.reachable(user);
    if (!reachable) return { items: [], total: 0, ...position, summary: summarize([]) };

    const where: Prisma.ClaimWhereInput = { AND: [reachable, ...this.filters(query)] };
    const [claims, total, groups] = await Promise.all([
      this.prisma.claim.findMany({
        where,
        include: {
          employee: { select: { firstName: true, lastName: true, avatarUrl: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.claim.count({ where }),
      this.prisma.claim.groupBy({ by: ['status'], where: reachable, _count: { _all: true }, _sum: { amount: true } }),
    ]);
    return {
      // Decimal serializes to a JSON string, so send numbers.
      items: claims.map((c) => ({ ...c, amount: Number(c.amount) })),
      total,
      ...position,
      summary: summarize(groups.map((g) => ({ status: g.status, count: g._count._all, amount: Number(g._sum.amount ?? 0) }))),
    };
  }

  private filters({ status, category, search }: ClaimsQueryDto): Prisma.ClaimWhereInput[] {
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    return [
      ...(status && status !== 'All' ? [{ status }] : []),
      ...(category ? [{ category }] : []),
      ...words.map((word) => {
        const contains = { contains: word, mode: 'insensitive' as const };
        return { OR: [{ employee: { firstName: contains } }, { employee: { lastName: contains } }, { description: contains }] };
      }),
    ];
  }

  private async checkDate(user: JwtPayload, employeeId: string, date: string) {
    const [timeZone, employee] = await Promise.all([
      orgTimeZone(this.prisma, user.orgId),
      this.prisma.employee.findFirst({ where: { id: employeeId, orgId: user.orgId }, select: { startDate: true } }),
    ]);
    const problem = claimDateProblem(date.slice(0, 10), todayIn(timeZone), employee ? toKey(employee.startDate) : null);
    if (problem) throw new BadRequestException(problem);
  }

  async submitClaim(dto: SubmitClaimDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    const employeeId = user.employeeId;
    const date = toDate(dto.date.slice(0, 10));
    await this.checkDate(user, employeeId, dto.date);

    return this.prisma.$transaction(async (tx) => {
      // Serialise one person's submissions, so a double click or a retry can't file the same expense twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'claim:' + employeeId}))`;
      const twin = await tx.claim.findFirst({
        where: { employeeId, category: dto.category, amount: dto.amount, date, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
        select: { id: true },
      });
      if (twin) throw new ConflictException('You just submitted this claim. Check your claims list before sending it again.');
      return tx.claim.create({
        data: { employeeId, category: dto.category, amount: dto.amount, date, description: dto.description },
      });
    });
  }

  /** The owner may fix a claim only while nobody has decided it. */
  async updateClaim(claimId: string, dto: UpdateClaimDto, user: JwtPayload) {
    const claim = await this.ownPending(claimId, user);
    if (dto.date) await this.checkDate(user, claim.employeeId, dto.date);
    const { count } = await this.prisma.claim.updateMany({
      where: { id: claimId, employeeId: claim.employeeId, status: 'PENDING' },
      data: {
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.date !== undefined && { date: toDate(dto.date.slice(0, 10)) }),
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });
    if (count === 0) throw new ConflictException('This claim has already been decided, so it can no longer be changed');
    const saved = await this.prisma.claim.findUniqueOrThrow({ where: { id: claimId } });
    return { ...saved, amount: Number(saved.amount) };
  }

  /** Withdrawing a pending claim removes it; a decided one stays as a record. */
  async cancelClaim(claimId: string, user: JwtPayload, ipAddress: string) {
    const claim = await this.ownPending(claimId, user);
    const { count } = await this.prisma.claim.deleteMany({ where: { id: claimId, employeeId: claim.employeeId, status: 'PENDING' } });
    if (count === 0) throw new ConflictException('This claim has already been decided, so it can no longer be withdrawn');
    await this.audit.log(user, {
      action: 'claim.withdrawn',
      resource: `Claim ${claimId}`,
      details: `Withdrew claim amount ${Number(claim.amount).toFixed(2)}`,
      ipAddress,
    });
    return { success: true };
  }

  private async ownPending(claimId: string, user: JwtPayload) {
    const claim = user.employeeId && await this.prisma.claim.findFirst({
      where: { id: claimId, employeeId: user.employeeId, employee: { orgId: user.orgId } },
      select: { employeeId: true, status: true, amount: true },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    if (claim.status !== 'PENDING') throw new ConflictException(`This claim is already ${claim.status.toLowerCase()}`);
    return claim;
  }

  approveClaim(claimId: string, user: JwtPayload, ipAddress: string) {
    return this.decide(claimId, 'APPROVED', user, ipAddress);
  }

  rejectClaim(claimId: string, user: JwtPayload, ipAddress: string) {
    return this.decide(claimId, 'REJECTED', user, ipAddress);
  }

  /** Your own claims plus those of the people you manage; null when there are neither. */
  private reachable(user: JwtPayload): Prisma.ClaimWhereInput | null {
    const scope = manageableEmployees(user);
    const either: Prisma.ClaimWhereInput[] = [
      ...(user.employeeId ? [{ employeeId: user.employeeId }] : []),
      ...(scope ? [{ employee: scope, NOT: LEAVER_PENDING }] : []),
    ];
    return either.length ? { employee: { orgId: user.orgId }, OR: either } : null;
  }

  // Only PENDING claims can be decided; the conditional update makes repeat clicks a 409 instead of a silent flip.
  private async decide(claimId: string, status: 'APPROVED' | 'REJECTED', user: JwtPayload, ipAddress: string) {
    const reachable = this.reachable(user);
    const existing = reachable && await this.prisma.claim.findFirst({
      where: { AND: [reachable, { id: claimId }] },
      select: { employeeId: true, employee: { select: { isActive: true } } },
    });
    if (!existing) throw new NotFoundException('Claim not found, or not from your team');
    if (!existing.employee.isActive) throw new BadRequestException('This person has left, so their claim can no longer be decided');
    if (existing.employeeId === user.employeeId) throw new ForbiddenException('You cannot review your own claim');

    const { count } = await this.prisma.claim.updateMany({
      where: { id: claimId, status: 'PENDING' },
      data: { status, reviewedBy: user.sub, reviewedAt: new Date() },
    });
    // Read after the update: someone else may have decided it since the check above.
    const claim = await this.prisma.claim.findUniqueOrThrow({ where: { id: claimId } });
    if (count === 0) throw new ConflictException(`Claim is already ${claim.status.toLowerCase()}`);

    const verb = status === 'APPROVED' ? 'approved' : 'rejected';
    await this.audit.log(user, {
      action: `claim.${verb}`,
      resource: `Claim ${claimId}`,
      details: `${status === 'APPROVED' ? 'Approved' : 'Rejected'} claim amount ${Number(claim.amount).toFixed(2)}`,
      ipAddress,
    });
    return claim;
  }
}
