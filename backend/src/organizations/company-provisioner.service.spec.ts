import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { CompanyProvisioner, slugFor, type ProvisionCompanyInput } from './company-provisioner.service';

function setup({ taken = false } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ highest: null }]),
    organization: { create: jest.fn().mockResolvedValue({ id: 'o1', name: 'Acme', plan: 'PRO_MAX' }) },
    subscription: { create: jest.fn() },
    user: {
      findUnique: jest.fn().mockResolvedValue(taken ? { id: 'u0' } : null),
      create: jest.fn().mockResolvedValue({ id: 'u1', email: 'asha@acme.com', role: 'HR_ADMIN' }),
    },
    department: { create: jest.fn().mockResolvedValue({ id: 'd1' }) },
    employee: { create: jest.fn().mockResolvedValue({ id: 'e1', firstName: 'Asha', lastName: 'Rao' }) },
    channel: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)) };
  return { tx, prisma, provisioner: new CompanyProvisioner(prisma as unknown as PrismaService) };
}

const input = (over: Partial<ProvisionCompanyInput> = {}): ProvisionCompanyInput => ({
  name: ' Acme ',
  plan: 'PRO_MAX',
  admin: { email: 'Asha@Acme.com', firstName: 'Asha', lastName: 'Rao', passwordHash: 'hash', mustChangePassword: false, title: 'Administrator' },
  ...over,
});

describe('CompanyProvisioner', () => {
  it('creates the company, its admin and the defaults in one transaction', async () => {
    const { tx, prisma, provisioner } = setup();
    await provisioner.provision(input());

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.organization.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: 'Acme', plan: 'PRO_MAX', timezone: 'Asia/Kolkata', workDays: [1, 2, 3, 4, 5] }) as unknown,
    });
    expect(tx.user.create).toHaveBeenCalledWith({
      data: { email: 'asha@acme.com', passwordHash: 'hash', mustChangePassword: false, role: 'HR_ADMIN', orgId: 'o1' },
    });
    expect(tx.department.create).toHaveBeenCalledWith({ data: { name: 'General', orgId: 'o1' } });
    expect(tx.employee.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1', orgId: 'o1', departmentId: 'd1', employeeCode: 'EMP-0001', email: 'asha@acme.com', salary: 0,
        // The salary history starts with the employee, in the same transaction.
        salaryRevisions: { create: expect.objectContaining({ orgId: 'o1', annualSalary: 0 }) as unknown },
      }) as unknown,
    });
    expect(tx.channel.create).toHaveBeenCalledWith({
      data: { orgId: 'o1', name: 'general', publicName: 'general', isPrivate: false, createdBy: 'u1', participants: { create: { userId: 'u1' } } },
    });
    expect(tx.subscription.create).not.toHaveBeenCalled();
  });

  it('records a trial when asked', async () => {
    const { tx, provisioner } = setup();
    const before = Date.now();
    await provisioner.provision(input({ trialDays: 14 }));
    const [[{ data }]] = tx.subscription.create.mock.calls as [{ data: { orgId: string; plan: string; status: string; currentPeriodEnd: Date } }][];
    expect(data).toMatchObject({ orgId: 'o1', plan: 'PRO_MAX', status: 'trialing' });
    const days = (data.currentPeriodEnd.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThan(14.01);
  });

  it('uses the given time zone and slug', async () => {
    const { tx, provisioner } = setup();
    await provisioner.provision(input({ timezone: 'Europe/London', slug: 'acme' }));
    expect(tx.organization.create).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: 'Europe/London', slug: 'acme' }) as unknown });
  });

  it('refuses an unknown time zone before writing anything', async () => {
    const { prisma, provisioner } = setup();
    await expect(provisioner.provision(input({ timezone: 'Mars/Base' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses the owner’s address', async () => {
    const { prisma, provisioner } = setup();
    const owner = input();
    owner.admin.email = ' Akhil@Monja.com ';
    await expect(provisioner.provision(owner)).rejects.toThrow('reserved for the platform owner');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses an address that already has an account, creating nothing', async () => {
    const { tx, provisioner } = setup({ taken: true });
    await expect(provisioner.provision(input())).rejects.toBeInstanceOf(ConflictException);
    expect(tx.organization.create).not.toHaveBeenCalled();
  });

  it('runs the claim first, and a failed claim creates nothing', async () => {
    const { tx, provisioner } = setup();
    const claim = jest.fn().mockRejectedValue(new BadRequestException('used'));
    await expect(provisioner.provision(input(), claim)).rejects.toThrow('used');
    expect(claim).toHaveBeenCalledWith(tx);
    expect(tx.organization.create).not.toHaveBeenCalled();
  });
});

describe('slugFor', () => {
  it('makes a unique, url-safe slug', () => {
    expect(slugFor('Acme & Sons, Ltd.')).toMatch(/^acme-sons-ltd-[a-z0-9]+$/);
    expect(slugFor('!!!')).toMatch(/^company-[a-z0-9]+$/);
  });
});
