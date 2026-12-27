import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, toDate, todayIn } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { setup } from './employees.mock-spec';
import { SalaryHistoryService } from './salary-history.service';
import { applyDueSalaries } from './salary-revisions';
import { SalaryScheduler } from './salary.scheduler';
import type { JobRunner } from '../jobs/job-runner.service';

const today = todayIn('Asia/Kolkata');
const edit = { firstName: 'A', lastName: 'B', title: 'T' };
const savedSalary = (s: ReturnType<typeof setup>) => ((s.tx.employee.update.mock.calls as unknown[][])[0][0] as { data: { salary?: number } }).data.salary;

describe('changing a salary', () => {
  it('records a raise from today, keeps the old pay from the start date, and stores the new salary', async () => {
    const s = setup();
    await s.accounts.update('e2', { ...edit, salary: 7 }, s.as('HR_ADMIN'));
    expect(s.revisions).toEqual([{ annualSalary: 1, effectiveFrom: '2026-01-01' }, { annualSalary: 7, effectiveFrom: today }]);
    expect(s.tx.salaryRevision.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { employeeId_effectiveFrom: { employeeId: 'e2', effectiveFrom: toDate(today) } },
      create: { orgId: 'o1', employeeId: 'e2', annualSalary: 7, effectiveFrom: toDate(today), changedById: 'me' },
    }));
    expect(savedSalary(s)).toBe(7);
  });

  it('only records a change dated ahead, and says the day in the audit', async () => {
    const s = setup();
    const day = addDays(today, 10);
    await s.accounts.update('e2', { ...edit, salary: 7, salaryEffectiveFrom: day }, s.as('HR_ADMIN'));
    expect(s.revisions.at(-1)).toEqual({ annualSalary: 7, effectiveFrom: day });
    expect(savedSalary(s)).toBe(1);
    expect(s.audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'employee.salary_changed', details: `Annual salary 1.00 → 7.00 from ${day}`,
    }));
  });

  it('keeps today\'s salary when a correction is dated before a later raise', async () => {
    const s = setup();
    s.revisions.push({ annualSalary: 1, effectiveFrom: '2026-01-01' }, { annualSalary: 5, effectiveFrom: addDays(today, -5) });
    await s.accounts.update('e2', { ...edit, salary: 3, salaryEffectiveFrom: '2026-03-01' }, s.as('HR_ADMIN'));
    expect(savedSalary(s)).toBe(5);
    expect(s.tx.salaryRevision.create).not.toHaveBeenCalled();
  });

  it('writes nothing when the salary stays the same', async () => {
    const s = setup();
    await s.accounts.update('e2', { ...edit, salary: 1 }, s.as('HR_ADMIN'));
    expect(s.tx.salaryRevision.upsert).not.toHaveBeenCalled();
    expect(savedSalary(s)).toBeUndefined();
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('refuses a change before the start date, and saves nothing', async () => {
    const s = setup();
    await expect(s.accounts.update('e2', { ...edit, salary: 7, salaryEffectiveFrom: '2025-12-31' }, s.as('HR_ADMIN')))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a change dated inside a month payroll already ran, inside the transaction', async () => {
    const s = setup();
    s.tx.payrollRun.findFirst.mockResolvedValue({ month: 12, year: 2026 });
    await expect(s.accounts.update('e2', { ...edit, salary: 7, salaryEffectiveFrom: '2026-12-15' }, s.as('HR_ADMIN')))
      .rejects.toThrow('Payroll for December 2026 has already been run. Date the change from 1 January 2027 or later.');
    expect(s.tx.payrollRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1' } }));
    expect(s.tx.salaryRevision.upsert).not.toHaveBeenCalled();
    expect(s.audit.log).not.toHaveBeenCalled();
  });

  it('still refuses HR dating a change to their own pay ahead', async () => {
    const s = setup();
    s.tx.user.count.mockResolvedValue(1);
    const self = { sub: 'me', orgId: 'o1', role: 'HR_ADMIN', employeeId: 'e1' } as JwtPayload;
    await expect(s.accounts.update('e1', { ...edit, salary: 9, salaryEffectiveFrom: addDays(today, 3) }, self)).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.tx.salaryRevision.upsert).not.toHaveBeenCalled();
  });

  it('starts a new hire\'s history on their start date, in the same create', async () => {
    const s = setup();
    await s.create('HR_ADMIN');
    expect(s.tx.employee.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      salaryRevisions: { create: { orgId: 'o1', annualSalary: 1, effectiveFrom: toDate('2026-01-01'), changedById: 'me' } },
    }) as unknown });
  });
});

describe('SalaryHistoryService', () => {
  const rows = [
    { id: 'r1', annualSalary: '600000', effectiveFrom: toDate('2026-01-01'), changedById: 'u-hr', createdAt: new Date() },
    { id: 'r2', annualSalary: '900000', effectiveFrom: toDate(addDays(today, 30)), changedById: null, createdAt: new Date() },
  ];
  const service = () => {
    const findFirst = jest.fn(({ where }: { where: { id: string; orgId: string } }) => Promise.resolve(
      where.id === 'e1' && where.orgId === 'o1' ? { id: 'e1', salary: '600000', org: { timezone: 'Asia/Kolkata' } } : null));
    const prisma = {
      employee: { findFirst, findMany: jest.fn().mockResolvedValue([{ userId: 'u-hr', firstName: 'Jyo', lastName: 'K' }]) },
      salaryRevision: { findMany: jest.fn().mockResolvedValue(rows) },
    };
    return new SalaryHistoryService(prisma as unknown as PrismaService);
  };
  const as = (role: string, employeeId: string | null = 'someone') => ({ sub: 'me', orgId: 'o1', role, employeeId }) as JwtPayload;

  it('shows HR the history with who changed it, newest first', async () => {
    const result = await service().history('e1', as('HR_ADMIN'));
    expect(result.currentSalary).toBe(600_000);
    expect(result.items.map((r) => [r.annualSalary, r.status, r.changedBy])).toEqual([[900_000, 'UPCOMING', null], [600_000, 'CURRENT', 'Jyo K']]);
  });

  it('lets people see their own, and nobody else see it', async () => {
    await expect(service().history('e1', as('EMPLOYEE', 'e1'))).resolves.toBeDefined();
    await expect(service().history('e1', as('MANAGER'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not find someone of another company', async () => {
    await expect(service().history('e1', { ...as('SUPER_ADMIN'), orgId: 'o2' })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('applyDueSalaries', () => {
  it("moves salaries to the revision due on each company's own today", async () => {
    const $executeRaw = jest.fn().mockResolvedValue(2);
    const db = { organization: { findMany: jest.fn().mockResolvedValue([{ id: 'a', timezone: 'Asia/Kolkata' }, { id: 'b', timezone: 'America/Los_Angeles' }]) }, $executeRaw };
    // 20:00 UTC on 31 Dec is already 1 Jan in India but still 31 Dec in California.
    expect(await applyDueSalaries(db, new Date('2026-12-31T20:00:00Z'))).toBe(4);
    expect($executeRaw.mock.calls.map((c: unknown[]) => [c[1], c[2]])).toEqual([['a', '2027-01-01'], ['b', '2026-12-31']]);
  });
});

describe('SalaryScheduler', () => {
  it('applies due salaries through JobRunner, so only one server does it', async () => {
    const run = jest.fn((_name: string, _gap: number, work: () => Promise<unknown>) => work());
    const db = { organization: { findMany: jest.fn().mockResolvedValue([]) }, $executeRaw: jest.fn() };
    await new SalaryScheduler(db as unknown as PrismaService, { run } as unknown as JobRunner).applyDue();
    expect(run).toHaveBeenCalledWith('salary-revisions-due', 50, expect.any(Function));
    expect(db.organization.findMany).toHaveBeenCalled();
  });
});
