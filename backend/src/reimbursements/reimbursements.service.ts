import type { ClaimStatus, Prisma } from '@prisma/client';
import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import type { ClaimsQueryDto } from './dto/claims-query.dto';
import type { SubmitClaimDto } from './dto/submit-claim.dto';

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

  async submitClaim(dto: SubmitClaimDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    if (new Date(dto.date) > new Date()) throw new BadRequestException('Expense date cannot be in the future');

    return this.prisma.claim.create({
      data: {
        employeeId: user.employeeId,
        category: dto.category,
        amount: dto.amount,
        date: new Date(dto.date),
        description: dto.description,
      },
    });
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
      ...(scope ? [{ employee: scope }] : []),
    ];
    return either.length ? { employee: { orgId: user.orgId }, OR: either } : null;
  }

  // Only PENDING claims can be decided; the conditional update makes repeat clicks a 409 instead of a silent flip.
  private async decide(claimId: string, status: 'APPROVED' | 'REJECTED', user: JwtPayload, ipAddress: string) {
    const reachable = this.reachable(user);
    const existing = reachable && await this.prisma.claim.findFirst({
      where: { AND: [reachable, { id: claimId }] },
      select: { employeeId: true },
    });
    if (!existing) throw new NotFoundException('Claim not found, or not from your team');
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
