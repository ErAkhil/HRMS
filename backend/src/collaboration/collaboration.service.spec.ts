import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { CollaborationService } from './collaboration.service';
import { ChannelMembersService } from './channel-members.service';
import { ChannelCallsService } from './channel-calls.service';

const user = { sub: 'me', orgId: 'o1', email: 'me@x.com', employeeId: null } as JwtPayload;
const row = { id: 'c1', orgId: 'o1', name: 'plans', isPrivate: true, createdBy: 'me', createdAt: new Date(0) };

type Query = { where: Record<string, unknown>; data: unknown };
const query = (mock: jest.Mock, call = 0) => (mock.mock.calls as [Query][])[call][0];

function setup(channelRow: typeof row | null = row) {
  const prisma = {
    channel: { findFirst: jest.fn().mockResolvedValue(channelRow), create: jest.fn().mockResolvedValue(row) },
    channelParticipant: {
      upsert: jest.fn(), createMany: jest.fn().mockResolvedValue({ count: 1 }), findMany: jest.fn().mockResolvedValue([{ userId: 'me' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }), deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    message: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
    employee: { findMany: jest.fn().mockResolvedValue([]) },
    videoCall: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }), count: jest.fn().mockResolvedValue(0) },
  };
  const events = { emitToUser: jest.fn(), emitToOrg: jest.fn(), removeFromChannel: jest.fn() };
  const deps = [prisma as unknown as PrismaService, events as unknown as EventsGateway] as const;
  return { prisma, events, service: new CollaborationService(...deps), members: new ChannelMembersService(...deps), calls: new ChannelCallsService(...deps) };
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
    expect(query(prisma.channel.create).data).toMatchObject({ name: 'secret-plans', publicName: null, isPrivate: true, participants: { create: { userId: 'me' } } });
    expect(events.emitToUser).toHaveBeenCalledWith('me', 'channel:created', expect.objectContaining({ id: 'c1' }));
    expect(events.emitToOrg).not.toHaveBeenCalled();
  });

  it('claims the name for a public channel, so only public names can clash', async () => {
    const { prisma, service } = setup();
    await service.createChannel(' Plans ', false, user);
    expect(query(prisma.channel.create).data).toMatchObject({ name: 'plans', publicName: 'plans', isPrivate: false });
  });

  it('answers a taken public name with 409', async () => {
    const { prisma, service } = setup();
    prisma.channel.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' }));
    await expect(service.createChannel('plans', false, user)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.createChannel('plans', false, user)).rejects.toThrow('That channel name is not available. Try another one.');
  });
});

describe('adding a member', () => {
  it('tells the added person, and only them', async () => {
    const { events, members } = setup();
    await members.addMember('c1', 'u2', user);
    expect(events.emitToUser.mock.calls).toEqual([['u2', 'channel:created', expect.objectContaining({ id: 'c1', isPrivate: true })]]);
    expect(events.emitToOrg).not.toHaveBeenCalled();
  });

  it('stays quiet for someone already in, and for a public channel', async () => {
    const existing = setup();
    existing.prisma.channelParticipant.createMany.mockResolvedValue({ count: 0 });
    await existing.members.addMember('c1', 'u2', user);
    const open = setup({ ...row, isPrivate: false });
    expect(await open.members.addMember('c1', 'u2', user)).toEqual({ success: true });
    expect(existing.events.emitToUser).not.toHaveBeenCalled();
    expect(open.events.emitToUser).not.toHaveBeenCalled();
  });

  it('refuses a hidden channel and a person outside the company', async () => {
    await expect(setup(null).members.addMember('c1', 'u2', user)).rejects.toBeInstanceOf(NotFoundException);
    const { prisma, members } = setup();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(members.addMember('c1', 'foreign', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.user.findFirst).where).toEqual({ id: 'foreign', orgId: 'o1', isActive: true });
    expect(prisma.channelParticipant.createMany).not.toHaveBeenCalled();
  });
});

describe('ending a call', () => {
  it('looks only at calls the user is part of', async () => {
    const { prisma, calls } = setup();
    await expect(calls.endCall('call1', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query(prisma.videoCall.findFirst).where.OR).toEqual([
      expect.objectContaining({ participants: { some: { userId: 'me' } } }),
      { conversation: { orgId: 'o1', OR: [{ user1Id: 'me' }, { user2Id: 'me' }] } },
    ]);
    expect(prisma.videoCall.update).not.toHaveBeenCalled();
  });
});

describe('membership', () => {
  it('reading or marking a public channel read does not make someone a member', async () => {
    const { prisma, service } = setup({ ...row, isPrivate: false });
    await service.getChannelMessages('c1', user);
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', createdAt: new Date(5) });
    await expect(service.markChannelRead('c1', user)).resolves.toEqual({ ok: true, lastReadMessageId: null });
    expect(prisma.channelParticipant.upsert).not.toHaveBeenCalled();
    expect(query(prisma.channelParticipant.updateMany).where).toEqual({ channelId: 'c1', userId: 'me' });
  });

  it('joining is explicit, and leaving removes only the caller', async () => {
    const { prisma, members } = setup({ ...row, isPrivate: false });
    await members.join('c1', user);
    expect(prisma.channelParticipant.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { channelId_userId: { channelId: 'c1', userId: 'me' } } }));
    await members.leave('c1', user);
    expect(query(prisma.channelParticipant.deleteMany).where).toEqual({ channelId: 'c1', userId: 'me' });
  });

  it('keeps the creator of a private channel in it, and refuses a hidden channel', async () => {
    await expect(setup().members.leave('c1', user)).rejects.toThrow('You created this private channel');
    await expect(setup(null).members.leave('c1', user)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('deleting a message', () => {
  const channel = { id: 'c1', orgId: 'o1', isPrivate: true, createdBy: 'me' };

  it('lets the sender delete it and tells the channel members', async () => {
    const { prisma, events, members } = setup();
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', senderId: 'me', channel });
    await members.deleteMessage('m1', user);
    expect(query(prisma.message.deleteMany).where).toEqual({ id: 'm1', senderId: 'me' });
    expect(events.emitToUser).toHaveBeenCalledWith('me', 'message:deleted', { id: 'm1', channelId: 'c1' });
  });

  it('refuses someone else\'s message and one in a hidden channel', async () => {
    const { prisma, members } = setup();
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', senderId: 'u2', channel });
    await expect(members.deleteMessage('m1', user)).rejects.toThrow('only delete your own');
    prisma.message.findFirst.mockResolvedValue(null);
    await expect(members.deleteMessage('m1', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.message.deleteMany).not.toHaveBeenCalled();
  });
});

describe('accepting a channel call', () => {
  it('only while it rings, and never by the caller', async () => {
    const { prisma, calls } = setup();
    prisma.videoCall.findFirst.mockResolvedValue({ id: 'call1', initiatorId: 'me', channelId: 'c1' });
    await expect(calls.acceptCall('call1', user)).rejects.toThrow('your own call');
    prisma.videoCall.findFirst.mockResolvedValue({ id: 'call1', initiatorId: 'u2', channelId: 'c1' });
    prisma.videoCall.updateMany.mockResolvedValue({ count: 0 });
    await expect(calls.acceptCall('call1', user)).rejects.toBeInstanceOf(ConflictException);
  });
});
