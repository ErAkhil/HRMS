import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { TimesheetApprovalsService } from './timesheet-approvals.service';
import { TimesheetWeekService } from './timesheet-week.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me', orgId = 'o1') => ({ sub: 'u1', orgId, employeeId, role }) as JwtPayload;
const sheet = (employeeId: string) => ({ employeeId, weekStart: new Date('2026-12-21T00:00:00Z'), employee: { firstName: 'Ann', lastName: 'Lee' } });

function setup(found: ReturnType<typeof sheet> | null = sheet('worker'), count = 1) {
  const db = {
    timesheet: {
      findFirst: jest.fn().mockResolvedValue(found),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({ status: 'APPROVED' }),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count }),
    },
    timesheetEntry: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { minutes: 450 } }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    employee: { findFirst: jest.fn().mockResolvedValue({ id: 'worker' }) },
    project: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }), findMany: jest.fn().mockResolvedValue([]) },
  };
  const audit = { log: jest.fn() };
  const prisma = db as unknown as PrismaService;
  const service = new TimesheetApprovalsService(prisma, new TimesheetWeekService(prisma), audit as unknown as AuditService);
  return { service, db, audit };
}

describe('TimesheetApprovalsService', () => {
  describe('deciding', () => {
    it("lets a manager approve a direct report's submitted week", async () => {
      const { service, db, audit } = setup();
      await expect(service.approve(as('MANAGER'), 'ts1', undefined, 'ip')).resolves.toEqual({ id: 'ts1', status: 'APPROVED' });
      expect(db.timesheet.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ts1', orgId: 'o1', employee: { orgId: 'o1', managerId: 'me' } } }));
      expect(db.timesheet.updateMany).toHaveBeenCalledWith({
        where: { id: 'ts1', status: 'SUBMITTED' },
        data: { status: 'APPROVED', decidedBy: 'u1', decidedAt: expect.any(Date) as Date, decisionNote: null },
      });
      expect(audit.log).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'timesheet.approved' }));
    });

    it("doesn't let a manager approve someone who isn't their report", async () => {
      const { service, db } = setup(null);
      await expect(service.approve(as('MANAGER'), 'ts1', undefined, 'ip')).rejects.toThrow(NotFoundException);
      expect(db.timesheet.updateMany).not.toHaveBeenCalled();
    });

    it.each(['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'] as const)('never lets a %s approve their own week', async (role) => {
      const { service, db } = setup(sheet('me'));
      await expect(service.approve(as(role), 'ts1', undefined, 'ip')).rejects.toThrow(ForbiddenException);
      await expect(service.reject(as(role), 'ts1', 'no', 'ip')).rejects.toThrow(ForbiddenException);
      expect(db.timesheet.updateMany).not.toHaveBeenCalled();
    });

    it("keeps HR to their own org", async () => {
      const { service, db } = setup(null);
      await expect(service.approve(as('HR_ADMIN', 'hr', 'o2'), 'ts1', undefined, 'ip')).rejects.toThrow(NotFoundException);
      expect(db.timesheet.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ts1', orgId: 'o2', employee: { orgId: 'o2' } } }));
    });

    it('turns an employee away', async () => {
      const { service, db } = setup();
      await expect(service.approve(as('EMPLOYEE'), 'ts1', undefined, 'ip')).rejects.toThrow(ForbiddenException);
      expect(db.timesheet.findFirst).not.toHaveBeenCalled();
    });

    it('needs a reason to reject', async () => {
      const { service, db } = setup();
      await expect(service.reject(as('HR_ADMIN'), 'ts1', '  ', 'ip')).rejects.toThrow(BadRequestException);
      await service.reject(as('HR_ADMIN'), 'ts1', ' Wrong project ', 'ip');
      expect(db.timesheet.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED', decisionNote: 'Wrong project' }) as object }));
    });

    it('decides only a submitted week, once', async () => {
      const { service } = setup(sheet('worker'), 0);
      await expect(service.approve(as('HR_ADMIN'), 'ts1', undefined, 'ip')).rejects.toThrow(ConflictException);
    });
  });

  describe('lists and reports', () => {
    it("lists the HR org's weeks but not their own", async () => {
      const { service, db } = setup();
      await service.list(as('HR_ADMIN', 'hr', 'o2'), {});
      const where = { orgId: 'o2', employee: { orgId: 'o2' }, status: 'SUBMITTED', employeeId: { not: 'hr' } };
      expect(db.timesheet.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
      expect(db.timesheet.count).toHaveBeenCalledWith({ where });
    });

    it('shows a week only to its owner or their manager', async () => {
      const { service, db } = setup(null);
      await expect(service.view(as('MANAGER'), 'ts1')).rejects.toThrow(NotFoundException);
      expect(db.timesheet.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'ts1', orgId: 'o1', OR: [{ employeeId: 'me' }, { employee: { orgId: 'o1', managerId: 'me' } }] },
      }));
    });

    it('refuses a report over 93 days', async () => {
      const { service } = setup();
      await expect(service.report(as('HR_ADMIN'), { from: '2026-01-01', to: '2026-04-04' })).rejects.toThrow('at most 93 days');
    });

    it("refuses a report on someone outside the manager's team", async () => {
      const { service, db } = setup();
      db.employee.findFirst.mockResolvedValue(null);
      await expect(service.report(as('MANAGER'), { from: '2026-12-01', to: '2026-12-31', employeeId: 'stranger' })).rejects.toThrow(NotFoundException);
    });

    it('groups approved hours in the database by project and person', async () => {
      const { service, db } = setup();
      db.timesheetEntry.groupBy
        .mockResolvedValueOnce([
          { projectId: 'p1', billable: true, _sum: { minutes: 120 } },
          { projectId: null, billable: false, _sum: { minutes: 30 } },
        ])
        .mockResolvedValueOnce([{ timesheetId: 'ts1', billable: true, _sum: { minutes: 120 } }, { timesheetId: 'ts1', billable: false, _sum: { minutes: 30 } }]);
      db.project.findMany.mockResolvedValue([{ id: 'p1', name: 'Apollo' }]);
      db.timesheet.findMany.mockResolvedValue([{ id: 'ts1', employeeId: 'worker', employee: { firstName: 'Ann', lastName: 'Lee' } }]);

      const report = await service.report(as('HR_ADMIN'), { from: '2026-12-01', to: '2026-12-31' });
      expect(report).toMatchObject({
        statuses: ['APPROVED'],
        total: { minutes: 150, billableMinutes: 120 },
        byProject: [{ projectId: 'p1', name: 'Apollo', minutes: 120 }, { projectId: null, name: 'No project', minutes: 30, billableMinutes: 0 }],
        byPerson: [{ employeeId: 'worker', name: 'Ann Lee', minutes: 150, billableMinutes: 120 }],
      });
      expect(db.timesheetEntry.groupBy).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ timesheet: { orgId: 'o1', status: { in: ['APPROVED'] }, employee: { orgId: 'o1' } } }) as object,
      }));
    });
  });
});
