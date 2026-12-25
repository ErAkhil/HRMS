import { ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { EventsGateway } from '../events/events.gateway';
import type { MailService } from '../mail/mail.service';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { CompanyProvisioner } from './company-provisioner.service';
import type { InvitationsService } from '../invitations/invitations.service';
import { OrganizationsService } from './organizations.service';

jest.mock('../common/utils/password-hash', () => ({ hash: jest.fn().mockResolvedValue('hashed') }));
jest.mock('../common/utils/temp-password', () => ({ generateTempPassword: jest.fn().mockReturnValue('random-unknown') }));

const DTO = { name: 'Apex', slug: 'apex', plan: 'PRO' as const, adminEmail: 'Lead@Apex.com', adminName: 'Asha Rao' };
const BOSS = { sub: 'me', orgId: 'o0', role: 'SUPER_ADMIN' } as JwtPayload;

function setup({ slugTaken = false } = {}) {
  const prisma = {
    organization: { findUnique: jest.fn().mockResolvedValue(slugTaken ? { id: 'x' } : null) },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const provisioner = { provision: jest.fn().mockResolvedValue({ org: { id: 'o1', name: 'Apex' }, user: { id: 'u1' } }) };
  const invitations = { inviteAdmins: jest.fn().mockResolvedValue({ sent: 1, failed: 0, skipped: [] }) };
  const audit = { log: jest.fn() };
  const service = new OrganizationsService(
    prisma as unknown as PrismaService, audit as unknown as AuditService, {} as PlanService, {} as MailService,
    {} as EventsGateway, {} as SessionStateService, provisioner as unknown as CompanyProvisioner, invitations as unknown as InvitationsService,
  );
  return { service, provisioner, audit, invitations };
}

describe('OrganizationsService.create', () => {
  it('provisions the company with an unknown random password and emails the admin an invitation', async () => {
    const { service, provisioner, audit, invitations } = setup();
    await expect(service.create(DTO, BOSS, 'ip')).resolves.toEqual({ id: 'o1', name: 'Apex', adminEmail: 'lead@apex.com', invited: true });
    expect(invitations.inviteAdmins).toHaveBeenCalledWith('o1', ['u1'], BOSS);
    expect(provisioner.provision).toHaveBeenCalledWith({
      name: 'Apex', slug: 'apex', plan: 'PRO',
      admin: { email: 'lead@apex.com', firstName: 'Asha', lastName: 'Rao', passwordHash: 'hashed', mustChangePassword: true, title: 'HR Administrator' },
    });
    expect(audit.log).toHaveBeenCalledWith(BOSS, expect.objectContaining({ action: 'org.created' }));
  });

  it('does not claim the admin was invited when the email failed', async () => {
    const { service, audit, invitations } = setup();
    invitations.inviteAdmins.mockResolvedValueOnce({ sent: 0, failed: 1, skipped: [] });
    await expect(service.create(DTO, BOSS, 'ip')).resolves.toMatchObject({ invited: false });
    expect(audit.log).toHaveBeenCalledWith(BOSS, expect.objectContaining({ details: expect.stringContaining('could not be emailed') as unknown }));
  });

  it('refuses a taken slug and the owner’s address', async () => {
    await expect(setup({ slugTaken: true }).service.create(DTO, BOSS, 'ip')).rejects.toBeInstanceOf(ConflictException);
    await expect(setup().service.create({ ...DTO, adminEmail: 'akhil@monja.com' }, BOSS, 'ip')).rejects.toThrow('reserved');
  });
});

describe('OrganizationsService.updatePlan', () => {
  function planSetup(subscription: { status: string } | null) {
    const prisma = {
      organization: { findUnique: jest.fn().mockResolvedValue({ id: 'o1', plan: 'PRO_MAX' }), update: jest.fn().mockReturnValue('org-op') },
      subscription: {
        updateMany: jest.fn(({ where }: { where: { status: string } }) => ({ count: subscription?.status === where.status ? 1 : 0 })),
      },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    };
    const audit = { log: jest.fn() };
    const plans = { invalidate: jest.fn() };
    const events = { emitToOrg: jest.fn() };
    const service = new OrganizationsService(
      prisma as unknown as PrismaService, audit as unknown as AuditService, plans as unknown as PlanService, {} as MailService,
      events as unknown as EventsGateway, {} as SessionStateService, {} as CompanyProvisioner, {} as InvitationsService,
    );
    return { service, prisma, audit };
  }

  it('turns a running trial into an active subscription on the chosen plan, in the same transaction', async () => {
    const { service, prisma, audit } = planSetup({ status: 'trialing' });
    await service.updatePlan({ orgId: 'o1', plan: 'PRO_MAX' }, BOSS, 'ip');
    expect(prisma.subscription.updateMany).toHaveBeenCalledWith({ where: { orgId: 'o1', status: 'trialing' }, data: { status: 'active', plan: 'PRO_MAX' } });
    expect(prisma.$transaction).toHaveBeenCalledWith(['org-op', { count: 1 }]);
    expect(audit.log).toHaveBeenCalledWith(BOSS, expect.objectContaining({ action: 'org.plan_changed', details: expect.stringContaining('trial ended') as unknown }));
  });

  it('changes only the plan when the company has no subscription', async () => {
    const { service, prisma, audit } = planSetup(null);
    await service.updatePlan({ orgId: 'o1', plan: 'PRO' }, BOSS, 'ip');
    expect(prisma.organization.update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { plan: 'PRO' } });
    expect(audit.log).toHaveBeenCalledWith(BOSS, expect.objectContaining({ details: 'Plan changed from PRO_MAX to PRO' }));
  });

  it('leaves a subscription that is not on trial alone', async () => {
    const { service, prisma } = planSetup({ status: 'expired' });
    await service.updatePlan({ orgId: 'o1', plan: 'PRO' }, BOSS, 'ip');
    // The filter only matches trialing rows, so an ended or active subscription is never rewritten.
    expect(prisma.subscription.updateMany.mock.calls[0][0]).toEqual({ where: { orgId: 'o1', status: 'trialing' }, data: { status: 'active', plan: 'PRO' } });
    expect(prisma.subscription.updateMany.mock.results[0].value).toEqual({ count: 0 });
  });
});

describe('OrganizationsService.requestUpgrade', () => {
  function upgradeSetup(admins: { email: string; orgId: string; role: string }[], hrEmail: string | null) {
    const prisma = {
      organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Apex', plan: 'PRO', hrEmail }) },
      user: { findMany: jest.fn().mockResolvedValue(admins) },
    };
    const mail = { send: jest.fn().mockResolvedValue(null) };
    const service = new OrganizationsService(
      prisma as unknown as PrismaService, { log: jest.fn() } as unknown as AuditService, {} as PlanService, mail as unknown as MailService,
      {} as EventsGateway, {} as SessionStateService, {} as CompanyProvisioner, {} as InvitationsService,
    );
    const request = () => service.requestUpgrade({ plan: 'PRO_MAX' }, { sub: 'hr', email: 'hr@apex.com', orgId: 'o1', role: 'HR_ADMIN' } as JwtPayload, 'ip');
    const sent = () => (mail.send.mock.calls as [{ to: string; orgId: string | null }][]).map(([m]) => [m.to, m.orgId]);
    return { request, sent };
  }

  it('emails the platform owner outside the company log and the company’s own admins inside it, never another company’s super admin', async () => {
    const { request, sent } = upgradeSetup([
      { email: 'akhil@monja.com', orgId: 'monja', role: 'SUPER_ADMIN' },
      { email: 'boss@apex.com', orgId: 'o1', role: 'HR_ADMIN' },
      { email: 'sa@ibm.com', orgId: 'ibm', role: 'SUPER_ADMIN' },
    ], 'people@apex.com');
    await request();
    expect(sent()).toEqual([['akhil@monja.com', null], ['boss@apex.com', 'o1'], ['people@apex.com', 'o1']]);
  });

  it('falls back to sales without super admins, and skips a missing HR address', async () => {
    const { request, sent } = upgradeSetup([], null);
    await request();
    expect(sent()).toEqual([['sales@monja.app', null]]);
  });
});
