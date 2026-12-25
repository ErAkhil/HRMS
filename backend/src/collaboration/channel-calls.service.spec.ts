import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EventsGateway } from '../events/events.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { fakeVideoCalls } from '../events/gateway-fakes.test-spec';
import { ChannelCallsService } from './channel-calls.service';

const as = (sub: string) => ({ sub, orgId: 'o1', email: `${sub}@x.com`, employeeId: null }) as JwtPayload;

// A channel call followed from start to end against a small stand-in for video_calls.
function setup() {
  const { calls, videoCall } = fakeVideoCalls();
  const prisma = {
    channel: { findFirst: jest.fn().mockResolvedValue({ id: 'c1', name: 'plans' }) },
    employee: { findUnique: jest.fn().mockResolvedValue(null) },
    videoCall,
    callParticipant: { upsert: jest.fn(), updateMany: jest.fn() },
  };
  const sent: { room: string; event: string; payload: unknown }[] = [];
  const events = { server: { to: (room: string) => ({ emit: (event: string, payload: unknown) => sent.push({ room, event, payload }) }) } };
  const service = new ChannelCallsService(prisma as unknown as PrismaService, events as unknown as EventsGateway);
  return { calls, prisma, sent, service };
}

describe('ChannelCallsService', () => {
  it('is answered once, then further members join the running call', async () => {
    const { calls, prisma, sent, service } = setup();
    const call = await service.initiateChannelCall('c1', 'video', as('host'));
    expect(sent[0]).toMatchObject({ room: 'channel:c1', event: 'call:initiated' });
    await service.acceptCall(call.id, as('a'));
    const startedAt = calls[0].startedAt;
    expect(calls[0].status).toBe('ACCEPTED');
    await expect(service.acceptCall(call.id, as('b'))).resolves.toEqual({ ok: true });
    // Joining doesn't restart the call's clock.
    expect(calls[0].startedAt).toBe(startedAt);
    expect(prisma.callParticipant.upsert).toHaveBeenCalledTimes(2);
  });

  it('refuses the caller answering their own call, and anyone once it has ended (409)', async () => {
    const { service } = setup();
    const call = await service.initiateChannelCall('c1', 'audio', as('host'));
    await expect(service.acceptCall(call.id, as('host'))).rejects.toBeInstanceOf(BadRequestException);
    await service.acceptCall(call.id, as('a'));
    await service.endCall(call.id, as('a'));
    await expect(service.acceptCall(call.id, as('b'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('is ended once: the second end changes and tells nothing', async () => {
    const { calls, sent, service } = setup();
    const call = await service.initiateChannelCall('c1', 'audio', as('host'));
    await service.acceptCall(call.id, as('a'));
    await service.endCall(call.id, as('host'));
    await service.endCall(call.id, as('a'));
    expect(calls[0].status).toBe('COMPLETED');
    expect(sent.filter((s) => s.event === 'call:ended')).toHaveLength(1);
  });
});
