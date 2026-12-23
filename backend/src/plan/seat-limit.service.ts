import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Plan, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { canAddSeats, seatLimitMessage, seatState, type SeatState } from './seat-limits.logic';

type Db = PrismaService | Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

export type TrialInfo = { plan: Plan; trialEndsAt: string; daysLeft: number };
export type SeatsOverview = SeatState & { trial: TrialInfo | null };

@Injectable()
export class SeatLimitService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Refuses adding `adding` active people when the company is past its limit plus grace.
   * Pass the transaction that creates or reactivates them: the company row is locked there,
   * so two people added at once can't both slip past the last free seat.
   * Returns the seat state after the addition, for a warning in the answer.
   */
  async assertCanAdd(orgId: string, adding = 1, tx?: Prisma.TransactionClient): Promise<SeatState> {
    const db: Db = tx ?? this.prisma;
    if (tx) await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${orgId} FOR UPDATE`;
    const { plan, used } = await this.usage(db, orgId);
    if (!canAddSeats(used, adding, plan)) {
      throw new ForbiddenException({ message: seatLimitMessage(used, adding, plan), code: 'SEAT_LIMIT', ...seatState(used, plan) });
    }
    return seatState(used + adding, plan);
  }

  async getState(orgId: string): Promise<SeatState> {
    const { plan, used } = await this.usage(this.prisma, orgId);
    return seatState(used, plan);
  }

  async overview(orgId: string, now = new Date()): Promise<SeatsOverview> {
    const [state, sub] = await Promise.all([
      this.getState(orgId),
      this.prisma.subscription.findUnique({ where: { orgId }, select: { plan: true, status: true, currentPeriodEnd: true } }),
    ]);
    const trial = sub?.status === 'trialing'
      ? { plan: sub.plan, trialEndsAt: sub.currentPeriodEnd.toISOString(), daysLeft: Math.max(0, Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / DAY_MS)) }
      : null;
    return { ...state, trial };
  }

  private async usage(db: Db, orgId: string): Promise<{ plan: Plan; used: number }> {
    const [org, used] = await Promise.all([
      db.organization.findUnique({ where: { id: orgId }, select: { plan: true } }),
      db.employee.count({ where: { orgId, isActive: true } }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    return { plan: org.plan, used };
  }
}
