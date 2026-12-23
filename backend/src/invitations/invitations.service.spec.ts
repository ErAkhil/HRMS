import 'reflect-metadata';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './invitation.logic';
import { InvitationStatusDto } from './dto/invitation.dto';
import { InvitationsService } from './invitations.service';

const HR = { sub: 'hr', email: 'hr@acme.com', orgId: 'o1', role: 'HR_ADMIN' } as JwtPayload;
const person = (id: string, over: Record<string, unknown> = {}) => ({
  id, email: `${id}@acme.com`, role: 'EMPLOYEE', isActive: true, lastLoginAt: null, employee: { firstName: id.toUpperCase() }, ...over,
});

type Created = { orgId: string; userId: string; tokenHash: string; expiresAt: Date; sentCount: number; invitedById: string };

function setup(people: ReturnType<typeof person>[], { previous = [] as { userId: string; _count: { _all: number } }[] } = {}) {
  const prisma = {
    user: { findMany: jest.fn().mockResolvedValue(people), count: jest.fn().mockResolvedValue(7) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Acme', timezone: 'Asia/Kolkata' }) },
    employee: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Neha', lastName: 'Kapoor' }) },
    invitation: {
      groupBy: jest.fn().mockResolvedValue(previous),
      updateMany: jest.fn().mockReturnValue('revoke-op'),
      createMany: jest.fn().mockReturnValue('create-op'),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const mail = { send: jest.fn().mockResolvedValue(null), appUrl: 'http://app' };
  const audit = { log: jest.fn() };
  const service = new InvitationsService(prisma as unknown as PrismaService, audit as unknown as AuditService, mail as unknown as MailService);
  const created = () => (prisma.invitation.createMany.mock.calls as [{ data: Created[] }][])[0]?.[0].data ?? [];
  const links = () => (mail.send.mock.calls as [{ to: string; content: { action: { url: string } } }][]).map(([m]) => m.content.action.url);
  return { service, prisma, mail, audit, created, links };
}

describe('InvitationsService.send', () => {
  it('stores only a hash of each emailed token, valid for 7 days', async () => {
    const { service, created, links, mail } = setup([person('u1'), person('u2')]);
    const before = Date.now();
    await expect(service.send(['u1', 'u2', 'u1'], HR, 'ip')).resolves.toEqual({ sent: 2, failed: 0, skipped: [] });

    const rows = created();
    const urls = links();
    expect(urls).toHaveLength(2);
    for (const [i, row] of rows.entries()) {
      const token = urls[i].split('/invite/')[1];
      expect(row.tokenHash).toBe(hashToken(token));
      expect(JSON.stringify(row)).not.toContain(token);
      expect(row).toMatchObject({ orgId: 'o1', invitedById: 'hr', sentCount: 1 });
      expect((row.expiresAt.getTime() - before) / 86_400_000).toBeCloseTo(7, 2);
    }
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'o1', to: 'u1@acme.com', event: 'invitation' }));
  });

  it('revokes the open invitation when sending again, in the same transaction', async () => {
    const { service, prisma, created } = setup([person('u1')], { previous: [{ userId: 'u1', _count: { _all: 2 } }] });
    await service.send(['u1'], HR, 'ip');
    expect(prisma.invitation.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ['u1'] }, acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(['revoke-op', 'create-op']);
    expect(created()[0].sentCount).toBe(3);
  });

  it('refuses the whole batch when any id is in another company', async () => {
    const { service, prisma, mail } = setup([person('u1')]);
    await expect(service.send(['u1', 'other-company'], HR, 'ip')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['u1', 'other-company'] }, orgId: 'o1' } }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('skips people who signed in, inactive people and the owner', async () => {
    const { service, created, audit } = setup([
      person('u1'),
      person('u2', { lastLoginAt: new Date() }),
      person('u3', { isActive: false }),
      person('owner', { email: 'akhil@monja.com', role: 'SUPER_ADMIN' }),
    ]);
    const result = await service.send(['u1', 'u2', 'u3', 'owner'], HR, 'ip');
    expect(result).toEqual({ sent: 1, failed: 0, skipped: [{ id: 'u2', reason: 'signed_in' }, { id: 'u3', reason: 'inactive' }, { id: 'owner', reason: 'owner' }] });
    expect(created().map((r) => r.userId)).toEqual(['u1']);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(HR, expect.objectContaining({ action: 'invitation.sent', details: 'Sent 1 invitation' }));
  });

  it('writes nothing and logs nothing when everyone is skipped', async () => {
    const { service, prisma, audit } = setup([person('u2', { lastLoginAt: new Date() })]);
    await expect(service.send(['u2'], HR, 'ip')).resolves.toEqual({ sent: 0, failed: 0, skipped: [{ id: 'u2', reason: 'signed_in' }] });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('an email that could not be sent', () => {
  it('is counted as failed, not sent, and its invitation is closed so the person can be invited again', async () => {
    const { service, prisma, mail, audit, created } = setup([person('u1'), person('u2')]);
    mail.send.mockResolvedValueOnce({ status: 'FAILED' }).mockResolvedValueOnce({ status: 'SENT' });
    await expect(service.send(['u1', 'u2'], HR, 'ip')).resolves.toEqual({ sent: 1, failed: 1, skipped: [] });
    expect(prisma.invitation.updateMany).toHaveBeenLastCalledWith({
      where: { tokenHash: { in: [created()[0].tokenHash] }, acceptedAt: null }, data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(audit.log).toHaveBeenCalledWith(HR, expect.objectContaining({ details: 'Sent 1 invitation' }));
  });

  it('writes no audit entry when none went out', async () => {
    const { service, mail, audit } = setup([person('u1')]);
    mail.send.mockResolvedValue({ status: 'FAILED' });
    await expect(service.send(['u1'], HR, 'ip')).resolves.toMatchObject({ sent: 0, failed: 1 });
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('InvitationStatusDto', () => {
  it('accepts an empty list, so a page showing nobody still gets the company’s count', async () => {
    const dto = plainToInstance(InvitationStatusDto, { userIds: '' });
    expect(dto.userIds).toEqual([]);
    await expect(validate(dto)).resolves.toEqual([]);
  });
});

describe('InvitationsService.sendToEveryone', () => {
  it('picks only active people in the company who never signed in and hold no usable invitation', async () => {
    const { service, prisma } = setup([person('u1')]);
    await expect(service.sendToEveryone(HR, 'ip')).resolves.toMatchObject({ sent: 1, remaining: 7 });
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        orgId: 'o1', isActive: true, lastLoginAt: null,
        invitations: { none: { acceptedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) as unknown } } },
      },
      take: 500,
    }));
  });
});

describe('InvitationsService.status and revoke', () => {
  it('reads only the caller’s company', async () => {
    const { service, prisma } = setup([]);
    prisma.invitation.findMany.mockResolvedValue([
      { id: 'i1', userId: 'u1', acceptedAt: null, revokedAt: null, expiresAt: new Date(Date.now() + 1000), lastSentAt: new Date(), sentCount: 1 },
    ]);
    const result = await service.status('o1', ['u1', 'u2']);
    expect(result).toMatchObject({ items: [{ userId: 'u1', invitationId: 'i1', status: 'pending' }], notInvited: 7 });
    expect(prisma.invitation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1', userId: { in: ['u1', 'u2'] } }, distinct: ['userId'] }));
  });

  it('revokes an open invitation in the company, 404 for another company, 409 once accepted', async () => {
    const { service, prisma, audit } = setup([]);
    prisma.invitation.findFirst.mockResolvedValueOnce({ id: 'i1', acceptedAt: null, revokedAt: null });
    await service.revoke('i1', HR, 'ip');
    expect(prisma.invitation.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'i1', orgId: 'o1' } }));
    expect(prisma.invitation.updateMany).toHaveBeenCalledWith({ where: { id: 'i1', acceptedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) as unknown } });
    expect(audit.log).toHaveBeenCalledWith(HR, expect.objectContaining({ action: 'invitation.revoked' }));

    prisma.invitation.findFirst.mockResolvedValueOnce(null);
    await expect(service.revoke('i9', HR, 'ip')).rejects.toBeInstanceOf(NotFoundException);
    prisma.invitation.findFirst.mockResolvedValueOnce({ id: 'i2', acceptedAt: new Date(), revokedAt: null });
    await expect(service.revoke('i2', HR, 'ip')).rejects.toBeInstanceOf(ConflictException);
  });
});
