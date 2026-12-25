import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { fakeVideoCalls } from '../events/gateway-fakes.test-spec';
import { DmCallsService } from './dm-calls.service';

const caller = { sub: 'u2', orgId: 'o1', email: 'u2@x.com', employeeId: null } as JwtPayload;
const callee: JwtPayload = { ...caller, sub: 'me', email: 'me@x.com' };

// A call followed from start to end against a small stand-in for video_calls.
function setup() {
  const { calls, videoCall } = fakeVideoCalls();
  const prisma = {
    directConversation: { findFirst: jest.fn().mockResolvedValue({ id: 'dm1', user1Id: 'me', user2Id: 'u2' }) },
    employee: { findUnique: jest.fn().mockResolvedValue(null) },
    videoCall,
    callParticipant: {
      upsert: jest.fn(), updateMany: jest.fn(),
      findFirst: jest.fn(({ where }: { where: { userId: { not: string } } }) => Promise.resolve({ userId: where.userId.not === 'me' ? 'u2' : 'me' })),
    },
  };
  const events = { emitToUser: jest.fn() };
  const service = new DmCallsService(prisma as unknown as PrismaService, events as unknown as EventsGateway);
  return { calls, events, service };
}

describe('DmCallsService', () => {
  it('rings the other person, is answered once, and refuses a second answer with 409', async () => {
    const { calls, events, service } = setup();
    const call = await service.initiateCall('dm1', 'audio', caller);
    expect(events.emitToUser).toHaveBeenCalledWith('me', 'call:incoming', expect.objectContaining({ callId: call.id, callerId: 'u2' }));
    await expect(service.acceptCall(call.id, callee)).resolves.toEqual({ ok: true });
    expect(calls[0].status).toBe('ACCEPTED');
    expect(events.emitToUser).toHaveBeenCalledWith('u2', 'call:accepted', { callId: call.id, acceptedById: 'me' });
    await expect(service.acceptCall(call.id, callee)).rejects.toBeInstanceOf(ConflictException);
  });

  it('never lets the caller answer their own call', async () => {
    const { service } = setup();
    const call = await service.initiateCall('dm1', 'video', caller);
    await expect(service.acceptCall(call.id, caller)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('is ended once: the second end changes and tells nothing', async () => {
    const { calls, events, service } = setup();
    const call = await service.initiateCall('dm1', 'audio', caller);
    await service.acceptCall(call.id, callee);
    events.emitToUser.mockClear();
    await service.endCall(call.id, callee);
    expect(calls[0].status).toBe('COMPLETED');
    expect(events.emitToUser).toHaveBeenCalledTimes(1);
    expect(events.emitToUser).toHaveBeenCalledWith('u2', 'call:ended', expect.objectContaining({ callId: call.id, endedBy: 'me' }));
    await expect(service.endCall(call.id, caller)).resolves.toEqual({ ok: true });
    expect(events.emitToUser).toHaveBeenCalledTimes(1);
    await expect(service.acceptCall(call.id, callee)).rejects.toBeInstanceOf(ConflictException);
  });
});
