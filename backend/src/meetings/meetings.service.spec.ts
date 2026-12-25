import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import { BOOKING_BUSY, MeetingsService, visibleMeetings } from './meetings.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;
const dto = (participantIds: string[]): CreateMeetingDto => ({
  title: 'Sync', type: 'Team', date: '2099-01-05', time: '10:00', durationMins: 30, platform: 'Zoom', participantIds,
});

const person = (id: string, isActive = true) => ({ id, userId: 'u-' + id, firstName: 'P', lastName: id, isActive });

function setup(inOrg: number, nearby: object[] = [], inactive: string[] = []) {
  const findMany = jest.fn((args: { where: { id: { in: string[] } } }) =>
    Promise.resolve(args.where.id.in.slice(0, inOrg).map((id) => person(id, !inactive.includes(id)))));
  const create = jest.fn().mockResolvedValue({ id: 'm1' });
  const executeRaw = jest.fn().mockResolvedValue(1);
  const tx = { meeting: { create, findMany: jest.fn().mockResolvedValue(nearby) }, $executeRaw: executeRaw };
  const organization = { findUnique: jest.fn().mockResolvedValue({ timezone: 'America/New_York' }) };
  const $transaction = jest.fn((fn: (t: typeof tx) => unknown) => fn(tx));
  const prisma = { employee: { findMany }, organization, $transaction } as unknown as PrismaService;
  return { service: new MeetingsService(prisma), findMany, create, executeRaw, tx };
}

describe('MeetingsService.createMeeting', () => {
  it('rejects participants from another organization', async () => {
    const { service, findMany, create } = setup(1);
    await expect(service.createMeeting(dto(['e1', 'foreign']), user)).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['e1', 'foreign'] }, orgId: 'o1' } }));
    expect(create).not.toHaveBeenCalled();
  });

  it('reads the time in the company’s time zone, whatever the server’s is', async () => {
    const { service, create } = setup(1);
    await service.createMeeting(dto(['e1']), user);
    const [[{ data }]] = create.mock.calls as [[{ data: { scheduledAt: Date } }]];
    expect(data.scheduledAt.toISOString()).toBe('2099-01-05T15:00:00.000Z');
    await expect(service.createMeeting({ ...dto(['e1']), time: '25:00' }, user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('adds a repeated participant once', async () => {
    const { service, create } = setup(2);
    await service.createMeeting(dto(['e1', 'e2', 'e1']), user);
    const [[{ data }]] = create.mock.calls as [[{ data: { participants: unknown } }]];
    expect(data.participants).toEqual({ create: [{ employeeId: 'e1' }, { employeeId: 'e2' }] });
  });
});

describe('MeetingsService.createMeeting refusals', () => {
  const at = (iso: string, durationMins: number, extra: object = {}) =>
    ({ scheduledAt: new Date(iso), durationMins, createdById: 'someone', participants: [], ...extra });

  it('refuses a start in the past', async () => {
    const { service, create } = setup(1);
    await expect(service.createMeeting({ ...dto(['e1']), date: '2020-01-05' }, user)).rejects.toThrow('must start in the future');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses an inactive invitee', async () => {
    const { service, create } = setup(2, [], ['e2']);
    await expect(service.createMeeting(dto(['e1', 'e2']), user)).rejects.toThrow('P e2 is no longer active');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a meeting that overlaps one of an invitee, naming them', async () => {
    const { service, create } = setup(1, [at('2099-01-05T14:45:00Z', 30, { participants: [{ employeeId: 'e2' }] })]);
    const promise = service.createMeeting(dto(['e2']), user);
    await expect(promise).rejects.toBeInstanceOf(ConflictException);
    await expect(service.createMeeting(dto(['e2']), user)).rejects.toThrow('P e2 already has a meeting');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses when the organiser invited themselves and is busy', async () => {
    const { service } = setup(2, [at('2099-01-05T15:00:00Z', 30, { participants: [{ employeeId: 'e1' }] })]);
    await expect(service.createMeeting(dto(['e1', 'e2']), user)).rejects.toThrow('You already have a meeting');
  });

  it('does not count the organiser as busy when they are not invited', async () => {
    const { service, create, tx } = setup(1, [at('2099-01-05T15:00:00Z', 30, { createdById: 'u1' })]);
    await service.createMeeting(dto(['e2']), user);
    expect(create).toHaveBeenCalled();
    const [[{ where }]] = tx.meeting.findMany.mock.calls as [[{ where: object }]];
    expect(where).toEqual(expect.objectContaining({ participants: { some: { employeeId: { in: ['e2'] } } } }));
    expect(where).not.toHaveProperty('OR');
  });

  it('answers 409 when the booking times out behind another one', async () => {
    const { service, tx } = setup(1);
    tx.meeting.findMany.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('timed out', { code: 'P2028', clientVersion: 'x' }));
    await expect(service.createMeeting(dto(['e2']), user)).rejects.toThrow(BOOKING_BUSY);
  });

  it('allows back-to-back meetings, and locks every person in a fixed order first', async () => {
    const { service, create, executeRaw, tx } = setup(2, [at('2099-01-05T14:30:00Z', 30)]);
    await service.createMeeting(dto(['e3', 'e2']), user);
    expect(create).toHaveBeenCalled();
    const keys = executeRaw.mock.calls.map((c: unknown[]) => c[1]);
    expect(keys).toEqual(['meeting:e2', 'meeting:e3']);
    expect(executeRaw.mock.invocationCallOrder[1]).toBeLessThan(tx.meeting.findMany.mock.invocationCallOrder[0]);
  });
});

describe('MeetingsService.getMeetings', () => {
  const minsAgo = (mins: number) => new Date(Date.now() - mins * 60_000);

  function list(longest: number | null = 120) {
    const findMany = jest.fn()
      .mockResolvedValueOnce([
        { id: 'running', scheduledAt: minsAgo(60), durationMins: 120 },
        { id: 'over', scheduledAt: minsAgo(60), durationMins: 30 },
      ])
      .mockResolvedValue([]);
    const count = jest.fn().mockResolvedValueOnce(7).mockResolvedValueOnce(60);
    const aggregate = jest.fn().mockResolvedValue({ _max: { durationMins: longest } });
    const prisma = { meeting: { findMany, count, aggregate } } as unknown as PrismaService;
    return { service: new MeetingsService(prisma), findMany, count, aggregate };
  }

  it('pages the past ones without those still running', async () => {
    const { service, findMany } = list();
    const result = await service.getMeetings({ ...user, role: 'HR_ADMIN' }, { when: 'past', page: 3 });
    expect(result).toEqual({ items: [], total: 60, page: 3, pageSize: 25, counts: { upcoming: 7, live: 1, past: 60 } });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { AND: [{ orgId: 'o1' }, { scheduledAt: { lte: expect.any(Date) as Date }, id: { notIn: ['running'] } }] },
      skip: 50, take: 25,
    }));
  });

  it('limits an employee to meetings they join or scheduled, in every query', async () => {
    const { service, findMany, count, aggregate } = list();
    await service.getMeetings(user, {});
    const own = { orgId: 'o1', OR: [{ participants: { some: { employeeId: 'e1' } } }, { createdById: 'u1' }] };
    const ownWhere = { where: expect.objectContaining({ AND: [own, expect.anything()] }) as object };
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining(own) as object }));
    expect(findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining(own) as object }));
    expect(findMany).toHaveBeenNthCalledWith(2, expect.objectContaining(ownWhere));
    expect(count).toHaveBeenNthCalledWith(1, ownWhere);
    expect(count).toHaveBeenNthCalledWith(2, ownWhere);
  });

  it('counts a period for the same people', async () => {
    const { service, count } = list();
    await service.countMeetings({ ...user, employeeId: null }, { from: '2026-12-23T00:00:00.000Z', to: '2026-12-24T00:00:00.000Z' });
    expect(count).toHaveBeenCalledWith({ where: {
      orgId: 'o1',
      OR: [{ participants: { some: { employeeId: '__NONE__' } } }, { createdById: 'u1' }],
      scheduledAt: { gte: new Date('2026-12-23T00:00:00.000Z'), lt: new Date('2026-12-24T00:00:00.000Z') },
    } });
  });
});

describe('visibleMeetings', () => {
  it('shows an employee the meetings they scheduled without joining', () => {
    expect(visibleMeetings(user)).toEqual({ orgId: 'o1', OR: [{ participants: { some: { employeeId: 'e1' } } }, { createdById: 'u1' }] });
  });

  it('limits a manager to their own meetings, so HR one-to-ones stay private', () => {
    expect(visibleMeetings({ ...user, role: 'MANAGER' })).toEqual(visibleMeetings(user));
  });

  it.each(['HR_ADMIN', 'SUPER_ADMIN'] as const)('keeps a %s to the whole company and nothing wider', (role) => {
    expect(visibleMeetings({ ...user, role })).toEqual({ orgId: 'o1' });
  });
});
