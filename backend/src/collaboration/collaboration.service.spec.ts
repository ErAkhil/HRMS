import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { CollaborationService } from './collaboration.service';

const user = { sub: 'me', orgId: 'o1', email: 'me@x.com', employeeId: null } as JwtPayload;
const row = { id: 'c1', orgId: 'o1', name: 'plans', isPrivate: true, createdBy: 'me', createdAt: new Date(0) };

type Query = { where: Record<string, unknown>; data: unknown };
const query = (mock: jest.Mock, call = 0) => (mock.mock.calls as [Query][])[call][0];

function setup(channelRow: typeof row | null = row) {
  const prisma = {
    channel: { findFirst: jest.fn().mockResolvedValue(channelRow), create: jest.fn().mockResolvedValue(row) },
    channelParticipant: {
      upsert: jest.fn(), createMany: jest.fn().mockResolvedValue({ count: 1 }), findMany: jest.fn().mockResolvedValue([{ userId: 'me' }]),
    },
    message: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
    employee: { findMany: jest.fn().mockResolvedValue([]) },
    videoCall: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn() },
  };
  const events = { emitToUser: jest.fn(), emitToOrg: jest.fn() };
  const service = new CollaborationService(prisma as unknown as PrismaService, events as unknown as EventsGateway);
  return { prisma, events, service };
}

describe('older channel messages', () => {
  it('only accepts a cursor from the same channel', async () => {
    const { prisma, service } = setup();
    await expect(service.getChannelMessages('c1', user, 'elsewhere')).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.message.findFirst).where).toEqual({ id: 'elsewhere', channelId: 'c1' });
    expect(prisma.message.findMany).not.toHaveBeenCalled();
  });

  it('checks the channel before the cursor', async () => {
    const { prisma, service } = setup(null);
    await expect(service.getChannelMessages('c1', user, 'm1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.message.findFirst).not.toHaveBeenCalled();
  });

  it('returns an array with or without a cursor, and filters only with one', async () => {
    const { prisma, service } = setup();
    expect(await service.getChannelMessages('c1', user)).toEqual([]);
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', createdAt: new Date(5) });
    expect(await service.getChannelMessages('c1', user, 'm1')).toEqual([]);
    expect(query(prisma.message.findMany).where).toEqual({ channelId: 'c1' });
    expect(query(prisma.message.findMany, 1).where).toMatchObject({ channelId: 'c1', OR: [{ createdAt: { lt: new Date(5) } }, { id: { lt: 'm1' } }] });
  });
});

describe('creating a channel', () => {
  it('writes the creator in the same query and tells only members about a private channel', async () => {
    const { prisma, events, service } = setup();
    await service.createChannel('  Secret Plans ', true, user);
    expect(query(prisma.channel.create).data).toMatchObject({ name: 'secret-plans', isPrivate: true, participants: { create: { userId: 'me' } } });
    expect(events.emitToUser).toHaveBeenCalledWith('me', 'channel:created', expect.objectContaining({ id: 'c1' }));
    expect(events.emitToOrg).not.toHaveBeenCalled();
  });

  it('answers a duplicate name with a conflict', async () => {
    const { prisma, service } = setup();
    prisma.channel.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' }));
    await expect(service.createChannel('plans', false, user)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('adding a member', () => {
  it('tells the added person, and only them', async () => {
    const { events, service } = setup();
    await service.addMember('c1', 'u2', user);
    expect(events.emitToUser.mock.calls).toEqual([['u2', 'channel:created', expect.objectContaining({ id: 'c1', isPrivate: true })]]);
    expect(events.emitToOrg).not.toHaveBeenCalled();
  });

  it('stays quiet for someone already in, and for a public channel', async () => {
    const existing = setup();
    existing.prisma.channelParticipant.createMany.mockResolvedValue({ count: 0 });
    await existing.service.addMember('c1', 'u2', user);
    const open = setup({ ...row, isPrivate: false });
    expect(await open.service.addMember('c1', 'u2', user)).toEqual({ success: true });
    expect(existing.events.emitToUser).not.toHaveBeenCalled();
    expect(open.events.emitToUser).not.toHaveBeenCalled();
  });

  it('refuses a hidden channel and a person outside the company', async () => {
    await expect(setup(null).service.addMember('c1', 'u2', user)).rejects.toBeInstanceOf(NotFoundException);
    const { prisma, service } = setup();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.addMember('c1', 'foreign', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.user.findFirst).where).toEqual({ id: 'foreign', orgId: 'o1', isActive: true });
    expect(prisma.channelParticipant.createMany).not.toHaveBeenCalled();
  });
});

describe('ending a call', () => {
  it('looks only at calls the user is part of', async () => {
    const { prisma, service } = setup();
    await expect(service.endCall('call1', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.videoCall.findFirst).where.OR).toEqual([
      expect.objectContaining({ participants: { some: { userId: 'me' } } }),
      { conversation: { orgId: 'o1', OR: [{ user1Id: 'me' }, { user2Id: 'me' }] } },
    ]);
    expect(prisma.videoCall.update).not.toHaveBeenCalled();
  });
});
