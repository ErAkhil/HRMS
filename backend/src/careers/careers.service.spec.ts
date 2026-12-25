import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CareersController } from './careers.controller';
import { CareersService } from './careers.service';
import type { CreateIntroductionDto } from './dto/careers.dto';

const admin = { sub: 'u1', orgId: 'o1', email: 'root@monja.com', role: 'SUPER_ADMIN' } as JwtPayload;
const dto = {
  name: 'Asha Rao', email: 'Asha@Example.com', area: 'ENGINEERING', roleTitle: ' ', consent: true,
  intro: 'I build reliable backend systems and would love to help Monja grow its platform team.',
} as CreateIntroductionDto;

function setup(opts: { recent?: boolean; inbox?: string; mailFails?: boolean; row?: Record<string, unknown> | null } = {}) {
  const prisma = {
    talentIntroduction: {
      findFirst: jest.fn().mockResolvedValue(opts.recent ? { id: 'old' } : null),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'i1', ...data })),
      findMany: jest.fn().mockResolvedValue([{ id: 'i1' }]),
      count: jest.fn().mockResolvedValue(41),
      groupBy: jest.fn().mockResolvedValue([{ status: 'NEW', _count: { _all: 30 } }, { status: 'ARCHIVED', _count: { _all: 11 } }]),
      findUnique: jest.fn().mockResolvedValue(opts.row === undefined ? { id: 'i1', status: 'NEW', name: 'Asha Rao', email: 'asha@example.com', phone: '+91 99999 00000', intro: 'Secret intro' } : opts.row),
      delete: jest.fn().mockResolvedValue({ id: 'i1' }),
      update: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'i1', ...data })),
    },
    $executeRaw: jest.fn(),
    $transaction: (fn: (tx: unknown) => unknown) => fn(prisma),
  };
  const mail = {
    appUrl: 'https://monja.app',
    send: opts.mailFails ? jest.fn().mockRejectedValue(new Error('smtp down')) : jest.fn().mockResolvedValue(null),
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn((key: string) => (key === 'CAREERS_INBOX' ? opts.inbox : undefined)) };
  const service = new CareersService(
    prisma as unknown as PrismaService, mail as unknown as MailService, audit as unknown as AuditService, config as unknown as ConfigService,
  );
  return { service, prisma, mail, audit };
}

describe('CareersController', () => {
  const handler = (name: keyof CareersController) => Object.getOwnPropertyDescriptor(CareersController.prototype, name)?.value as object;

  it('leaves the public submit open and keeps the portal to super admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, handler('submit'))).toBeUndefined();
    expect(Reflect.getMetadata(ROLES_KEY, handler('submit'))).toBeUndefined();
    for (const fn of [handler('list'), handler('get'), handler('update'), handler('remove')]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, fn)).toEqual([JwtAuthGuard, RolesGuard]);
      expect(Reflect.getMetadata(ROLES_KEY, fn)).toEqual(['SUPER_ADMIN']);
    }
  });

  it('limits submissions per email and per address', () => {
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler('submit'))).toBe(3);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler('submit'))).toBe(86_400_000);
    expect(Reflect.getMetadata('THROTTLER:LIMITip', handler('submit'))).toBe(5);
    expect(Reflect.getMetadata('THROTTLER:TTLip', handler('submit'))).toBe(3_600_000);
  });
});

describe('CareersService.submit', () => {
  it('checks for a recent introduction under a per-email lock, so parallel submits store one row', async () => {
    const { service, prisma } = setup();
    await service.submit(dto, '1.2.3.4');
    expect(prisma.$executeRaw).toHaveBeenCalled();
    expect(prisma.talentIntroduction.create).toHaveBeenCalledTimes(1);
  });

  it('stores a lowercased row with the address and greets the applicant', async () => {
    const { service, prisma, mail } = setup();
    await expect(service.submit(dto, '1.2.3.4')).resolves.toEqual({ ok: true });
    expect((prisma.talentIntroduction.findFirst.mock.calls[0] as [{ where: { email: string } }])[0].where.email).toBe('asha@example.com');
    expect((prisma.talentIntroduction.create.mock.calls[0] as [{ data: unknown }])[0].data).toMatchObject({ email: 'asha@example.com', roleTitle: null, ip: '1.2.3.4' });
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ orgId: null, to: 'asha@example.com', event: 'careers.introduction_received' }));
  });

  it('also tells the team when CAREERS_INBOX is set', async () => {
    const { service, mail } = setup({ inbox: 'talent@monja.app' });
    await service.submit(dto, '1.2.3.4');
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'talent@monja.app', event: 'careers.introduction_team' }));
  });

  it('answers success without storing or mailing for the same email within 30 days', async () => {
    const now = new Date('2026-12-23T00:00:00Z');
    const { service, prisma, mail } = setup({ recent: true });
    await expect(service.submit(dto, '1.2.3.4', now)).resolves.toEqual({ ok: true });
    const where = (prisma.talentIntroduction.findFirst.mock.calls[0] as [{ where: { createdAt: { gte: Date } } }])[0].where;
    expect(where.createdAt.gte.toISOString()).toBe('2026-11-23T00:00:00.000Z');
    expect(prisma.talentIntroduction.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('drops honeypot submissions silently', async () => {
    const { service, prisma, mail } = setup();
    await expect(service.submit({ ...dto, website: 'http://spam' }, '1.2.3.4')).resolves.toEqual({ ok: true });
    expect(prisma.talentIntroduction.findFirst).not.toHaveBeenCalled();
    expect(prisma.talentIntroduction.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('still succeeds when email sending fails', async () => {
    const { service, prisma } = setup({ inbox: 'talent@monja.app', mailFails: true });
    await expect(service.submit(dto, '1.2.3.4')).resolves.toEqual({ ok: true });
    expect(prisma.talentIntroduction.create).toHaveBeenCalled();
  });
});

describe('CareersService portal', () => {
  it('pages newest first with filters and counts that ignore the status tab', async () => {
    const { service, prisma } = setup();
    const res = await service.list({ page: 2, pageSize: 10, status: 'NEW', area: 'HR', search: ' Asha ' });
    const args = prisma.talentIntroduction.findMany.mock.calls[0] as [Record<string, unknown>];
    expect(args[0]).toMatchObject({ skip: 10, take: 10, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    expect(args[0].where).toMatchObject({ status: 'NEW', area: 'HR', OR: [{ name: { contains: 'Asha', mode: 'insensitive' } }, { email: { contains: 'asha' } }] });
    const groupWhere = (prisma.talentIntroduction.groupBy.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where;
    expect(groupWhere).not.toHaveProperty('status');
    expect(res).toEqual({ items: [{ id: 'i1' }], total: 41, page: 2, pageSize: 10, counts: { NEW: 30, REVIEWED: 0, CONTACTED: 0, ARCHIVED: 11 } });
  });

  it('returns 404 for an unknown id', async () => {
    const { service } = setup({ row: null });
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('audits a status change and saves the note', async () => {
    const { service, prisma, audit } = setup();
    await service.update('i1', { status: 'CONTACTED', note: ' Call on Monday ' }, admin, '9.9.9.9');
    expect(prisma.talentIntroduction.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { status: 'CONTACTED', note: 'Call on Monday' } });
    expect(audit.log).toHaveBeenCalledWith(admin, expect.objectContaining({ action: 'talent.status_changed', ipAddress: '9.9.9.9' }));
  });

  it('does not audit a note-only save', async () => {
    const { service, audit } = setup();
    await service.update('i1', { note: '' }, admin, '9.9.9.9');
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('CareersService.remove', () => {
  it('hard-deletes and audits only a masked name and email', async () => {
    const { service, prisma, audit } = setup();
    await expect(service.remove('i1', admin, '9.9.9.9')).resolves.toEqual({ ok: true });
    expect(prisma.talentIntroduction.delete).toHaveBeenCalledWith({ where: { id: 'i1' } });
    const [, entry] = audit.log.mock.calls[0] as [JwtPayload, { action: string; details: string }];
    expect(entry.action).toBe('talent.deleted');
    expect(entry.details).toContain('a***@example.com');
    expect(entry.details).toContain('A*** R***');
    expect(entry.details).not.toMatch(/asha@|Asha|Rao|99999|Secret/);
  });

  it('returns 404 for an unknown id without deleting or auditing', async () => {
    const { service, prisma, audit } = setup({ row: null });
    await expect(service.remove('nope', admin, '9.9.9.9')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.talentIntroduction.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
