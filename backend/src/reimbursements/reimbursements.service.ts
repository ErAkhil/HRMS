import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { SubmitClaimDto } from './dto/submit-claim.dto';

@Injectable()
export class ReimbursementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getClaims(status: string | undefined, user: JwtPayload) {
    const where: Record<string, unknown> = { employee: { orgId: user.orgId } };

    if (user.role === 'EMPLOYEE' && user.employeeId) {
      where.employeeId = user.employeeId;
    }

    if (status && status !== 'All') {
      where.status = status;
    }

    const claims = await this.prisma.claim.findMany({
      where,
      include: {
        employee: { select: { firstName: true, lastName: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Decimal serializes to a JSON string; clients sum these, so send numbers.
    return claims.map((c) => ({ ...c, amount: Number(c.amount) }));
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

  async approveClaim(claimId: string, user: JwtPayload, ipAddress: string) {
    const existing = await this.prisma.claim.findUnique({
      where: { id: claimId },
      select: { id: true, employee: { select: { orgId: true } } },
    });

    if (existing?.employee?.orgId !== user.orgId) {
      throw new NotFoundException('Claim not found');
    }

    const claim = await this.transition(claimId, user, 'APPROVED');
    const amount = Number(claim.amount);

    await this.audit.log(user, {
      action: 'claim.approved',
      resource: `Claim ${claimId}`,
      details: `Approved claim amount ${amount.toFixed(2)}`,
      ipAddress,
    });

    return claim;
  }

  async rejectClaim(claimId: string, user: JwtPayload, ipAddress: string) {
    const existing = await this.prisma.claim.findUnique({
      where: { id: claimId },
      select: { id: true, employee: { select: { orgId: true } } },
    });

    if (existing?.employee?.orgId !== user.orgId) {
      throw new NotFoundException('Claim not found');
    }

    const claim = await this.transition(claimId, user, 'REJECTED');
    const amount = Number(claim.amount);

    await this.audit.log(user, {
      action: 'claim.rejected',
      resource: `Claim ${claimId}`,
      details: `Rejected claim amount ${amount.toFixed(2)}`,
      ipAddress,
    });

    return claim;
  }

  // Only PENDING claims can be decided; the conditional update makes repeat clicks a 409 instead of a silent flip.
  private async transition(claimId: string, user: JwtPayload, status: 'APPROVED' | 'REJECTED') {
    const existing = await this.prisma.claim.findUnique({ where: { id: claimId }, select: { employeeId: true, status: true } });
    if (existing?.employeeId === user.employeeId && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You cannot review your own claim');
    }
    const { count } = await this.prisma.claim.updateMany({
      where: { id: claimId, status: 'PENDING' },
      data: { status, reviewedBy: user.sub, reviewedAt: new Date() },
    });
    if (count === 0) throw new ConflictException(`Claim is already ${existing?.status.toLowerCase()}`);
    return this.prisma.claim.findUniqueOrThrow({ where: { id: claimId } });
  }
}
