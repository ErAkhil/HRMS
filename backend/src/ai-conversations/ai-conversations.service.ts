import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { Plan } from '@prisma/client';

const CONVERSATION_LIMITS: Record<Plan, number> = {
  BASIC: 0,
  PRO: 10,
  PRO_PLUS: 50,
  PRO_MAX: Infinity,
};

const MESSAGE_LIMITS: Record<Plan, number> = {
  BASIC: 20,
  PRO: 50,
  PRO_PLUS: 100,
  PRO_MAX: 200,
};

@Injectable()
export class AiConversationsService {
  constructor(private prisma: PrismaService, private plans: PlanService) {}

  /** From the company's stored plan, not the token's, which is out of date after a plan change. */
  private async limitFor(user: JwtPayload): Promise<number> {
    return CONVERSATION_LIMITS[await this.plans.planOf(user.orgId)] ?? 0;
  }

  async listConversations(user: JwtPayload) {
    const limit = await this.limitFor(user);
    if (limit === 0) {
      throw new ForbiddenException('Chat history requires PRO plan or higher');
    }

    return this.prisma.aiConversation.findMany({
      where: { userId: user.sub, orgId: user.orgId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true } },
      },
    });
  }

  async getConversation(id: string, user: JwtPayload) {
    const limit = await this.limitFor(user);
    if (limit === 0) {
      throw new ForbiddenException('Chat history requires PRO plan or higher');
    }

    const conv = await this.prisma.aiConversation.findFirst({
      where: { id, userId: user.sub, orgId: user.orgId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, role: true, content: true, createdAt: true },
        },
      },
    });

    if (!conv) throw new NotFoundException('Conversation not found');
    return conv;
  }

  async createConversation(user: JwtPayload, title: string) {
    const limit = await this.limitFor(user);
    if (limit === 0) {
      throw new ForbiddenException('Chat history requires PRO plan or higher');
    }

    const own = { userId: user.sub, orgId: user.orgId };
    // One new chat at a time per person, so parallel requests can't each see room for one more.
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'ai-conversations:' + user.sub}))`;
      if (limit !== Infinity) {
        const excess = (await tx.aiConversation.count({ where: own })) - limit + 1;
        if (excess > 0) {
          // The oldest go, so the new one fits within the limit.
          const oldest = await tx.aiConversation.findMany({ where: own, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: excess, select: { id: true } });
          await tx.aiConversation.deleteMany({ where: { ...own, id: { in: oldest.map((c) => c.id) } } });
        }
      }
      return tx.aiConversation.create({
        data: { ...own, title },
        select: { id: true, title: true, createdAt: true, updatedAt: true },
      });
    });
  }

  async appendMessages(
    conversationId: string,
    user: JwtPayload,
    messages: Array<{ role: string; content: string }>,
  ) {
    const limit = await this.limitFor(user);
    if (limit === 0) {
      throw new ForbiddenException('Chat history requires PRO plan or higher');
    }

    const conv = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId: user.sub, orgId: user.orgId },
    });
    if (!conv) throw new NotFoundException('Conversation not found');

    await this.prisma.aiMessage.createMany({
      data: messages.map((m) => ({
        conversationId,
        role: m.role,
        content: m.content,
      })),
    });

    await this.prisma.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
  }

  async deleteConversation(id: string, user: JwtPayload) {
    const conv = await this.prisma.aiConversation.findFirst({
      where: { id, userId: user.sub, orgId: user.orgId },
    });
    if (!conv) throw new NotFoundException('Conversation not found');

    await this.prisma.aiConversation.delete({ where: { id } });
  }

  async getPlanInfo(user: JwtPayload) {
    const plan = await this.plans.planOf(user.orgId);
    const limit = CONVERSATION_LIMITS[plan] ?? 0;
    const msgLimit = MESSAGE_LIMITS[plan] ?? 30;
    return {
      plan,
      historyEnabled: limit > 0,
      maxConversations: limit === Infinity ? null : limit,
      maxMessagesPerThread: msgLimit,
    };
  }
}
