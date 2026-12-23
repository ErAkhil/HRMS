import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { JobRunner } from '../jobs/job-runner.service';
import type { MailService } from '../mail/mail.service';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import { LifecycleRemindersService } from './lifecycle-reminders.service';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;

describe('LifecycleRemindersService.remindExit', () => {
  function setup() {
    const findFirst = jest.fn().mockResolvedValue(null);
    const send = jest.fn();
    const service = new LifecycleRemindersService(
      { employee: { findFirst } } as unknown as PrismaService, {} as PlanService, { send } as unknown as MailService, {} as AuditService, {} as JobRunner,
    );
    return { service, findFirst, send };
  }

  it.each([
    ['MANAGER', { orgId: 'o1', managerId: 'e1' }],
    ['HR_ADMIN', { orgId: 'o1' }],
  ] as const)('limits a %s to the people they manage', async (role, scope) => {
    const { service, findFirst, send } = setup();
    await expect(service.remindExit('e2', as(role))).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [scope, { id: 'e2', exitReason: { not: null } }] } }));
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses employees', async () => {
    const { service, findFirst } = setup();
    await expect(service.remindExit('e2', as('EMPLOYEE'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
