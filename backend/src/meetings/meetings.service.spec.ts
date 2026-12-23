import { BadRequestException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { CreateMeetingDto } from './dto/create-meeting.dto';
import { MeetingsService, visibleMeetings } from './meetings.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;
const dto = (participantIds: string[]): CreateMeetingDto => ({
  title: 'Sync', type: 'Team', date: '2026-01-05', time: '10:00', durationMins: 30, platform: 'Zoom', participantIds,
});

function setup(inOrg: number) {
  const count = jest.fn().mockResolvedValue(inOrg);
  const create = jest.fn().mockResolvedValue({ id: 'm1' });
  const organization = { findUnique: jest.fn().mockResolvedValue({ timezone: 'America/New_York' }) };
  const prisma = { employee: { count }, meeting: { create }, organization } as unknown as PrismaService;
  return { service: new MeetingsService(prisma), count, create };
}

describe('MeetingsService.createMeeting', () => {
  it('rejects participants from another organization', async () => {
    const { service, count, create } = setup(1);
    await expect(service.createMeeting(dto(['e1', 'foreign']), user)).rejects.toBeInstanceOf(BadRequestException);
    expect(count).toHaveBeenCalledWith({ where: { id: { in: ['e1', 'foreign'] }, orgId: 'o1' } });
    expect(create).not.toHaveBeenCalled();
  });

  it('reads the time in the company’s time zone, whatever the server’s is', async () => {
    const { service, create } = setup(1);
    await service.createMeeting(dto(['e1']), user);
    const [[{ data }]] = create.mock.calls as [[{ data: { scheduledAt: Date } }]];
    expect(data.scheduledAt.toISOString()).toBe('2026-01-05T15:00:00.000Z');
    await expect(service.createMeeting({ ...dto(['e1']), time: '25:00' }, user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('adds a repeated participant once', async () => {
    const { service, create } = setup(2);
    await service.createMeeting(dto(['e1', 'e2', 'e1']), user);
    const [[{ data }]] = create.mock.calls as [[{ data: { participants: unknown } }]];
    expect(data.participants).toEqual({ create: [{ employeeId: 'e1' }, { employeeId: 'e2' }] });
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
    const result = await service.getMeetings({ ...user, role: 'MANAGER' }, { when: 'past', page: 3 });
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

  it.each(['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'] as const)('keeps a %s to the whole company and nothing wider', (role) => {
    expect(visibleMeetings({ ...user, role })).toEqual({ orgId: 'o1' });
  });
});
