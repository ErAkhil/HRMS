import { CallSweepService } from './call-sweep.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { EventsGateway } from './events.gateway';
import type { JobRunner } from '../jobs/job-runner.service';

const now = new Date('2026-12-25T10:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const convo = { id: 'dm1', user1Id: 'a', user2Id: 'b' };
const base = { orgId: 'o1', initiatorId: 'a', callType: 'video', channelId: null, conversation: convo, participants: [] as { userId: string; leftAt: Date | null }[] };

function setup(calls: object[], { updated = 1, sockets = 0 } = {}) {
  const prisma = {
    videoCall: { findMany: jest.fn().mockResolvedValue(calls), updateMany: jest.fn().mockResolvedValue({ count: updated }) },
    callParticipant: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    directConversation: { findFirst: jest.fn().mockResolvedValue({ id: 'dm1' }) },
    directMessage: { create: jest.fn().mockResolvedValue({ id: 'm1', content: '{}', createdAt: now }) },
    employee: { findFirst: jest.fn().mockResolvedValue({ firstName: 'Ann', lastName: 'Lee', avatarUrl: null }) },
  };
  const emit = jest.fn();
  const fetchSockets = jest.fn().mockResolvedValue(new Array(sockets).fill({}));
  const server = { in: jest.fn(() => ({ fetchSockets })), to: jest.fn(() => ({ emit })) };
  const events = { server, emitToUser: jest.fn() };
  const jobs = { run: jest.fn((_n: string, _g: number, work: () => Promise<unknown>) => work()) };
  const service = new CallSweepService(prisma as unknown as PrismaService, events as unknown as EventsGateway, jobs as unknown as JobRunner);
  return { prisma, events, server, emit, fetchSockets, jobs, service };
}

// The first argument of a mock's first call, typed for the assertion.
const firstArg = <T>(mock: jest.Mock): T => (mock.mock.calls as unknown[][])[0][0] as T;
type Written = { data: { content: string } & Record<string, unknown> };

describe('closing stale calls', () => {
  it('misses a socket call nobody answered, writes it into the chat and tells both people', async () => {
    const t = setup([{ ...base, id: 'c1', status: 'RINGING', createdAt: ago(3 * 60_000), startedAt: null }]);
    expect(await t.service.closeStale(now)).toBe(1);
    expect(t.prisma.videoCall.updateMany).toHaveBeenCalledWith({ where: { id: 'c1', status: 'RINGING' }, data: { status: 'MISSED', endedAt: now, durationSeconds: 0 } });
    expect(firstArg<Written>(t.prisma.directMessage.create).data).toMatchObject({ conversationId: 'dm1', senderId: 'a' });
    expect(JSON.parse(firstArg<Written>(t.prisma.directMessage.create).data.content)).toEqual({ __call__: true, callType: 'video', status: 'missed', duration: 0 });
    expect(t.events.emitToUser).toHaveBeenCalledWith('a', 'call:end', { fromId: 'b' });
    expect(t.events.emitToUser).toHaveBeenCalledWith('b', 'call:end', { fromId: 'a' });
    expect(t.events.emitToUser).toHaveBeenCalledWith('b', 'dm:new', expect.objectContaining({ id: 'm1' }));
    expect(t.fetchSockets).not.toHaveBeenCalled();
  });

  it('does nothing more when a hang-up or another run closed the call first', async () => {
    const t = setup([{ ...base, id: 'c1', status: 'RINGING', createdAt: ago(3 * 60_000), startedAt: null }], { updated: 0 });
    expect(await t.service.closeStale(now)).toBe(0);
    expect(t.prisma.directMessage.create).not.toHaveBeenCalled();
    expect(t.events.emitToUser).not.toHaveBeenCalled();
  });

  it('leaves an answered call while either person is connected, and ends it once both are gone', async () => {
    const call = { ...base, id: 'c2', status: 'ACCEPTED', createdAt: ago(11 * 60_000), startedAt: ago(10 * 60_000) };
    const live = setup([call], { sockets: 1 });
    expect(await live.service.closeStale(now)).toBe(0);
    expect(live.server.in).toHaveBeenCalledWith(['user:a', 'user:b']);
    expect(live.prisma.videoCall.updateMany).not.toHaveBeenCalled();

    const gone = setup([call]);
    expect(await gone.service.closeStale(now)).toBe(1);
    expect(firstArg<{ data: unknown }>(gone.prisma.videoCall.updateMany).data).toEqual({ status: 'COMPLETED', endedAt: now, durationSeconds: 600 });
    expect(JSON.parse(firstArg<Written>(gone.prisma.directMessage.create).data.content)).toMatchObject({ status: 'ended', duration: 600 });
  });

  it('keeps a call open when it cannot tell who is connected', async () => {
    const t = setup([{ ...base, id: 'c2', status: 'ACCEPTED', createdAt: ago(11 * 60_000), startedAt: ago(10 * 60_000) }]);
    t.fetchSockets.mockRejectedValue(new Error('timeout'));
    expect(await t.service.closeStale(now)).toBe(0);
  });

  it('ends a channel call for its room and marks everyone left, with no chat entry', async () => {
    const t = setup([{ ...base, id: 'c3', status: 'ACCEPTED', channelId: 'ch1', conversation: null, createdAt: ago(10 * 60_000), startedAt: ago(9 * 60_000), participants: [{ userId: 'a', leftAt: null }] }]);
    expect(await t.service.closeStale(now)).toBe(1);
    expect(t.prisma.callParticipant.updateMany).toHaveBeenCalledWith({ where: { callId: 'c3', leftAt: null }, data: { leftAt: now } });
    expect(t.server.to).toHaveBeenCalledWith('channel:ch1');
    expect(t.emit).toHaveBeenCalledWith('call:ended', { callId: 'c3', endedBy: null, durationSeconds: 540 });
    expect(t.prisma.directMessage.create).not.toHaveBeenCalled();
  });

  it('runs through the job runner and asks only for open calls', async () => {
    const t = setup([]);
    await t.service.sweep();
    expect(t.jobs.run).toHaveBeenCalledWith('stale-calls', 1, expect.any(Function));
    expect(firstArg<{ where: { AND: unknown[] } }>(t.prisma.videoCall.findMany).where.AND[0]).toEqual({ status: { in: ['INITIATED', 'RINGING', 'ACCEPTED'] } });
  });
});
