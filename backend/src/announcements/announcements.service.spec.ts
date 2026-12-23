import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { EventsGateway } from '../events/events.gateway';
import { AnnouncementsService } from './announcements.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', employeeId, role }) as JwtPayload;
const policy = { id: 'a1', orgId: 'o1', title: 'Policy', body: 'Read me', pinned: false, requiresAck: true, departmentId: 'sales', expiresAt: null, publishedAt: new Date(), authorId: 'u9', createdAt: new Date() };

type Reader = { id: string; orgId: string; departmentId: string | null };
type SetupOptions = { found?: typeof policy | null; reader?: Reader | null; department?: { id: string } | null };

function setup({ found = policy, reader = { id: 'me', orgId: 'o1', departmentId: 'sales' }, department = { id: 'sales' } }: SetupOptions = {}) {
  const prisma = {
    announcement: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(found),
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: 'new', ...args.data })),
      update: jest.fn().mockResolvedValue(policy),
      deleteMany: jest.fn().mockResolvedValue({ count: found ? 1 : 0 }),
    },
    announcementAck: { upsert: jest.fn().mockResolvedValue({ ackAt: new Date() }), findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(3) },
    employee: { findFirst: jest.fn().mockResolvedValue(reader), count: jest.fn().mockResolvedValue(7), findMany: jest.fn().mockResolvedValue([]) },
    department: { findFirst: jest.fn().mockResolvedValue(department), findMany: jest.fn().mockResolvedValue([]) },
  };
  const events = { emitToOrg: jest.fn() };
  return { service: new AnnouncementsService(prisma as unknown as PrismaService, events as unknown as EventsGateway), prisma, events };
}

describe('AnnouncementsService.list', () => {
  it('lists to an employee only the company-wide ones and those of their own department', async () => {
    const { service, prisma } = setup({ reader: { id: 'me', orgId: 'o1', departmentId: 'support' } });
    await service.list({}, as('EMPLOYEE'));
    const { where } = (prisma.announcement.findMany.mock.calls[0] as [{ where: { orgId: string; OR: unknown[] } }])[0];
    expect(where.orgId).toBe('o1');
    expect(where.OR).toEqual([{ departmentId: null }, { departmentId: 'support' }]);
    expect(JSON.stringify(where)).not.toContain('sales');
  });

  it('lists everything in the company, expired included, to HR', async () => {
    const { service, prisma } = setup();
    await service.list({}, as('HR_ADMIN'));
    expect(prisma.announcement.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1' } }));
  });

  it('asks an employee without a profile to get one, instead of crashing', async () => {
    const { service } = setup({ reader: null });
    await expect(service.list({}, as('EMPLOYEE', null))).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AnnouncementsService.acknowledge', () => {
  it('records a confirmation once for someone in the audience', async () => {
    const { service, prisma } = setup();
    await service.acknowledge('a1', as('EMPLOYEE'));
    expect(prisma.announcementAck.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {}, create: { announcementId: 'a1', employeeId: 'me' } }));
  });

  it('refuses someone outside the department', async () => {
    const { service, prisma } = setup({ reader: { id: 'me', orgId: 'o1', departmentId: 'support' } });
    await expect(service.acknowledge('a1', as('EMPLOYEE'))).rejects.toThrow('not meant for you');
    expect(prisma.announcementAck.upsert).not.toHaveBeenCalled();
  });

  it('refuses an announcement that needs no confirmation, or has expired', async () => {
    await expect(setup({ found: { ...policy, requiresAck: false } }).service.acknowledge('a1', as('EMPLOYEE'))).rejects.toThrow('does not need');
    await expect(setup({ found: { ...policy, expiresAt: new Date(Date.now() - 1) } as unknown as typeof policy }).service.acknowledge('a1', as('EMPLOYEE'))).rejects.toThrow('expired');
  });
});

describe('AnnouncementsService writes', () => {
  it('stops HR of another company from editing or deleting', async () => {
    const { service, prisma } = setup({ found: null });
    const dto = { title: 'New', body: 'Text' };
    await expect(service.update('a1', dto, as('HR_ADMIN'))).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.announcement.findFirst).toHaveBeenCalledWith({ where: { id: 'a1', orgId: 'o1' } });
    expect(prisma.announcement.update).not.toHaveBeenCalled();
    await expect(service.remove('a1', as('HR_ADMIN'))).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.announcement.deleteMany).toHaveBeenCalledWith({ where: { id: 'a1', orgId: 'o1' } });
  });

  it('refuses a department of another company', async () => {
    const { service, prisma } = setup({ department: null });
    await expect(service.create({ title: 'Hi all', body: 'x', departmentId: 'theirs' }, as('HR_ADMIN'))).rejects.toThrow('Department not found');
    expect(prisma.department.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'theirs', orgId: 'o1' } }));
  });

  it('pushes only company-wide announcements to the whole company', async () => {
    const { service, events } = setup();
    await service.create({ title: 'Sales only', body: 'x', departmentId: 'sales' }, as('HR_ADMIN'));
    expect(events.emitToOrg).not.toHaveBeenCalled();
    await service.create({ title: 'Everyone', body: 'x' }, as('HR_ADMIN'));
    expect(events.emitToOrg).toHaveBeenCalledWith('o1', 'announcement:new', expect.objectContaining({ title: 'Everyone' }));
  });

  it('counts confirmations among the active audience only', async () => {
    const { service, prisma } = setup();
    await expect(service.acknowledgements('a1', {}, as('HR_ADMIN'))).resolves.toMatchObject({ audience: 7, acknowledged: 3 });
    const audience = { orgId: 'o1', isActive: true, departmentId: 'sales' };
    expect(prisma.employee.count).toHaveBeenCalledWith({ where: audience });
    expect(prisma.announcementAck.count).toHaveBeenCalledWith({ where: { announcementId: 'a1', employee: audience } });
  });
});
