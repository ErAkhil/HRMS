import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AiConversationsService } from './ai-conversations.service';

const user = { sub: 'u1', orgId: 'o1', plan: 'PRO_MAX' } as JwtPayload;

function setup(plan: string, stored: number) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    aiConversation: {
      count: jest.fn().mockResolvedValue(stored),
      findMany: jest.fn((args: { take: number }) => Promise.resolve(Array.from({ length: args.take }, (_, i) => ({ id: `old${i}` })))),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({ id: 'new' }),
    },
  };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
  const plans = { planOf: jest.fn().mockResolvedValue(plan) };
  return { tx, plans, service: new AiConversationsService(prisma as unknown as PrismaService, plans as unknown as PlanService) };
}

describe('AiConversationsService.createConversation', () => {
  it('locks the person first, then counts and makes room within the limit', async () => {
    const { tx, service } = setup('PRO', 11);
    await service.createConversation(user, 'Hi');
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.aiConversation.count.mock.invocationCallOrder[0]);
    expect(tx.aiConversation.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }] }));
    expect(tx.aiConversation.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', orgId: 'o1', id: { in: ['old0', 'old1'] } } });
    expect(tx.aiConversation.create).toHaveBeenCalled();
  });

  it('deletes nothing below the limit, and never counts on an unlimited plan', async () => {
    const below = setup('PRO', 3);
    await below.service.createConversation(user, 'Hi');
    expect(below.tx.aiConversation.deleteMany).not.toHaveBeenCalled();
    const unlimited = setup('PRO_MAX', 500);
    await unlimited.service.createConversation(user, 'Hi');
    expect(unlimited.tx.aiConversation.count).not.toHaveBeenCalled();
  });

  it('uses the company plan from the database, not the token', async () => {
    const { service, plans, tx } = setup('BASIC', 0);
    await expect(service.createConversation(user, 'Hi')).rejects.toThrow('PRO plan');
    expect(plans.planOf).toHaveBeenCalledWith('o1');
    expect(tx.aiConversation.create).not.toHaveBeenCalled();
  });
});
