import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { ChannelMembersService } from './channel-members.service';

const me = { sub: 'me', orgId: 'o1', email: 'me@x.com', employeeId: null } as JwtPayload;
const channel = (isPrivate: boolean, createdBy = 'boss') => ({ id: 'c1', orgId: 'o1', name: 'plans', isPrivate, createdBy, createdAt: new Date(0) });

function setup(row: ReturnType<typeof channel> | null) {
  const prisma = {
    channel: { findFirst: jest.fn().mockResolvedValue(row) },
    channelParticipant: { upsert: jest.fn(), deleteMany: jest.fn().mockResolvedValue({ count: 1 }), findMany: jest.fn().mockResolvedValue([{ userId: 'me' }, { userId: 'boss' }]) },
    message: { findFirst: jest.fn().mockResolvedValue(null), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const events = { emitToUser: jest.fn(), emitToOrg: jest.fn(), removeFromChannel: jest.fn() };
  return { prisma, events, members: new ChannelMembersService(prisma as unknown as PrismaService, events as unknown as EventsGateway) };
}

describe('ChannelMembersService.join', () => {
  it('adds only the caller, with what was posted so far counted as read', async () => {
    const { prisma, members } = setup(channel(false));
    await members.join('c1', me);
    expect(prisma.channelParticipant.upsert).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: 'c1', userId: 'me' } },
      create: { channelId: 'c1', userId: 'me', lastReadAt: expect.any(Date) as Date },
      update: {},
    });
  });

  it('refuses a channel the caller cannot see', async () => {
    const { prisma, members } = setup(null);
    await expect(members.join('c1', me)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.channelParticipant.upsert).not.toHaveBeenCalled();
  });
});

describe('ChannelMembersService.leave', () => {
  it('takes the caller and their open tabs out of a private channel', async () => {
    const { prisma, events, members } = setup(channel(true));
    await members.leave('c1', me);
    expect(prisma.channelParticipant.deleteMany).toHaveBeenCalledWith({ where: { channelId: 'c1', userId: 'me' } });
    expect(events.removeFromChannel).toHaveBeenCalledWith('me', 'c1');
  });

  it('leaves the tabs of a public channel in its room, since everyone can still read it', async () => {
    const { prisma, events, members } = setup(channel(false));
    await members.leave('c1', me);
    expect(prisma.channelParticipant.deleteMany).toHaveBeenCalled();
    expect(events.removeFromChannel).not.toHaveBeenCalled();
  });

  it('keeps the creator of a private channel in it', async () => {
    const { prisma, members } = setup(channel(true, 'me'));
    await expect(members.leave('c1', me)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.channelParticipant.deleteMany).not.toHaveBeenCalled();
  });
});

describe('ChannelMembersService.deleteMessage', () => {
  const inChannel = { id: 'c1', orgId: 'o1', isPrivate: true, createdBy: 'boss' };

  it('deletes the sender\'s own message once and tells the members', async () => {
    const { prisma, events, members } = setup(channel(true));
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', senderId: 'me', channel: inChannel });
    await members.deleteMessage('m1', me);
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({ where: { id: 'm1', senderId: 'me' } });
    expect(events.emitToUser).toHaveBeenCalledWith('me', 'message:deleted', { id: 'm1', channelId: 'c1' });
    expect(events.emitToUser).toHaveBeenCalledWith('boss', 'message:deleted', { id: 'm1', channelId: 'c1' });
  });

  it('tells nobody when it was already gone', async () => {
    const { prisma, events, members } = setup(channel(true));
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', senderId: 'me', channel: inChannel });
    prisma.message.deleteMany.mockResolvedValue({ count: 0 });
    await members.deleteMessage('m1', me);
    expect(events.emitToUser).not.toHaveBeenCalled();
  });

  it('refuses someone else\'s message and a message in a hidden channel', async () => {
    const { prisma, members } = setup(channel(true));
    prisma.message.findFirst.mockResolvedValue({ id: 'm1', senderId: 'boss', channel: inChannel });
    await expect(members.deleteMessage('m1', me)).rejects.toBeInstanceOf(BadRequestException);
    prisma.message.findFirst.mockResolvedValue(null);
    await expect(members.deleteMessage('m1', me)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.message.deleteMany).not.toHaveBeenCalled();
  });
});
