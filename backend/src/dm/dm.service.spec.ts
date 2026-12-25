import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { DmService } from './dm.service';
import { DmCallsService } from './dm-calls.service';

const user = { sub: 'me', orgId: 'o1', email: 'me@x.com', employeeId: null } as JwtPayload;
const mine = { orgId: 'o1', OR: [{ user1Id: 'me' }, { user2Id: 'me' }] };

type Query = { where: Record<string, unknown>; data: unknown };
const query = (mock: jest.Mock, call = 0) => (mock.mock.calls as [Query][])[call][0];

function setup() {
  const prisma = {
    employee: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(1) },
    directConversation: { findFirst: jest.fn().mockResolvedValue(null), createMany: jest.fn().mockResolvedValue({ count: 0 }), findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'new' }) },
    directMessage: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({ id: 'm1', createdAt: new Date(0) }) },
    videoCall: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    callParticipant: { upsert: jest.fn(), updateMany: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
  };
  const events = { emitToUser: jest.fn() };
  const deps = [prisma as unknown as PrismaService, events as unknown as EventsGateway] as const;
  return { prisma, events, service: new DmService(...deps), calls: new DmCallsService(...deps) };
}

describe('starting a chat', () => {
  it('lists only active colleagues', async () => {
    const { prisma, service } = setup();
    await service.listUsers(user);
    expect(query(prisma.employee.findMany).where).toEqual({ orgId: 'o1', userId: { not: 'me' }, isActive: true, user: { isActive: true } });
  });

  it('refuses someone who is inactive or in another company', async () => {
    const { prisma, service } = setup();
    await expect(service.getOrCreateConversation('u2', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.employee.findFirst).where).toEqual({ userId: 'u2', orgId: 'o1', isActive: true, user: { isActive: true } });
    expect(prisma.directConversation.createMany).not.toHaveBeenCalled();
  });

  it('opens the same chat for both when the other person starts it at the same moment', async () => {
    const { prisma, service } = setup();
    prisma.employee.findFirst.mockResolvedValue({ id: 'e2' });
    expect(await service.getOrCreateConversation('u2', user)).toEqual({ id: 'new' });
    expect(prisma.directConversation.createMany).toHaveBeenCalledWith({ data: [{ orgId: 'o1', user1Id: 'me', user2Id: 'u2' }], skipDuplicates: true });
  });

  it('still opens an existing chat with someone who has left', async () => {
    const { prisma, service } = setup();
    prisma.directConversation.findFirst.mockResolvedValue({ id: 'old' });
    expect(await service.getOrCreateConversation('u2', user)).toEqual({ id: 'old' });
    expect(query(prisma.directConversation.findFirst).where.orgId).toBe('o1');
  });
});

describe('older direct messages', () => {
  it('only accepts a cursor from the same conversation', async () => {
    const { prisma, service } = setup();
    prisma.directConversation.findFirst.mockResolvedValue({ id: 'dm1', user1Id: 'me', user2Id: 'u2' });
    await expect(service.getMessages('dm1', user, 'elsewhere')).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.directMessage.findFirst).where).toEqual({ id: 'elsewhere', conversationId: 'dm1' });

    prisma.directMessage.findFirst.mockResolvedValue({ id: 'm1', createdAt: new Date(5) });
    expect(await service.getMessages('dm1', user, 'm1')).toEqual([]);
    expect(query(prisma.directMessage.findMany).where).toMatchObject({ conversationId: 'dm1', OR: [{}, { id: { lt: 'm1' } }] });
  });
});

describe('direct calls', () => {
  it('cannot be accepted or ended by someone outside the conversation', async () => {
    const { prisma, events, calls } = setup();
    await expect(calls.acceptCall('call1', user)).rejects.toBeInstanceOf(NotFoundException);
    await expect(calls.endCall('call1', user)).rejects.toBeInstanceOf(NotFoundException);
    for (const call of [0, 1]) expect(query(prisma.videoCall.findFirst, call).where).toEqual({ id: 'call1', orgId: 'o1', conversation: mine });
    expect(prisma.videoCall.updateMany).not.toHaveBeenCalled();
    expect(events.emitToUser).not.toHaveBeenCalled();
  });

  it('is accepted only while ringing, and never by the caller', async () => {
    const { prisma, calls } = setup();
    prisma.videoCall.findFirst.mockResolvedValue({ id: 'call1', initiatorId: 'u2' });
    await calls.acceptCall('call1', user);
    const wheres = (prisma.videoCall.updateMany.mock.calls as [Query][]).map(([q]) => q.where);
    expect(wheres.slice(0, 2).every((w) => JSON.stringify(w).startsWith('{"AND":[{"id":"call1"}'))).toBe(true);
    expect(wheres[2]).toEqual({ id: 'call1', status: { in: ['INITIATED', 'RINGING'] } });
    prisma.videoCall.updateMany.mockResolvedValue({ count: 0 });
    await expect(calls.acceptCall('call1', user)).rejects.toBeInstanceOf(ConflictException);
    prisma.videoCall.findFirst.mockResolvedValue({ id: 'call1', initiatorId: 'me' });
    await expect(calls.acceptCall('call1', user)).rejects.toThrow('your own call');
  });

  it('is ended once: an ended call keeps its length and tells nobody', async () => {
    const { prisma, events, calls } = setup();
    prisma.videoCall.findFirst.mockResolvedValueOnce({ id: 'call1', initiatorId: 'u2' }).mockResolvedValueOnce(null);
    await expect(calls.endCall('call1', user)).resolves.toEqual({ ok: true });
    // Only the stale-call sweep of this one call ran; the call itself was not ended again.
    for (const [q] of prisma.videoCall.updateMany.mock.calls as [Query][]) expect(q.where).toHaveProperty('AND');
    expect(events.emitToUser).not.toHaveBeenCalled();
  });
});

describe('messages to someone who left', () => {
  it('are refused, while the chat itself still opens', async () => {
    const { prisma, service } = setup();
    prisma.directConversation.findFirst.mockResolvedValue({ id: 'dm1', user1Id: 'me', user2Id: 'u2' });
    prisma.employee.count.mockResolvedValue(0);
    await expect(service.sendMessage('dm1', 'hi', user)).rejects.toThrow('no longer active');
    expect(query(prisma.employee.count).where).toEqual({ userId: 'u2', orgId: 'o1', isActive: true, user: { isActive: true } });
    expect(prisma.directMessage.create).not.toHaveBeenCalled();
  });
});

describe('the list of chats', () => {
  it.each([['{"__call__":true,"callType":"audio","status":"missed","duration":0}', '📞 Call'], ['hello', 'hello']])('previews %s as %s', async (content, preview) => {
    const { service } = setup();
    const rows = [{ id: 'dm1', user1Id: 'me', user2Id: 'u2', messages: [{ content, createdAt: new Date(0) }] }];
    const prisma = {
      directConversation: { findMany: jest.fn().mockResolvedValue(rows) },
      directMessage: { groupBy: jest.fn().mockResolvedValue([]) },
      employee: { findMany: jest.fn().mockResolvedValue([]) },
    };
    Object.assign(service, { prisma });
    expect((await service.getConversations(user))[0].lastMessage).toBe(preview);
  });
});
