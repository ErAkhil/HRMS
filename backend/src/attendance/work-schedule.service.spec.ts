import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PlanService } from '../plan/plan.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { AttendanceContextService } from './attendance-context.service';
import { WorkScheduleService } from './work-schedule.service';

const hr = { sub: 'u1', orgId: 'o1', role: 'HR_ADMIN' } as JwtPayload;
type Include = { _count: { select: { employees: true | { where: { isActive: boolean } } } } };

function setup(staff: { isActive: boolean }[]) {
  const remove = jest.fn().mockResolvedValue({});
  const prisma = {
    workSchedule: {
      findFirst: ({ include }: { include: Include }) => {
        const wanted = include._count.select.employees;
        const employees = wanted === true ? staff.length : staff.filter((e) => e.isActive === wanted.where.isActive).length;
        return Promise.resolve({ id: 's1', name: 'Night', isDefault: false, _count: { employees } });
      },
      delete: remove,
    },
  } as unknown as PrismaService;
  const audit = { log: () => Promise.resolve() } as unknown as AuditService;
  return { remove, service: new WorkScheduleService(prisma, audit, {} as PlanService, {} as AttendanceContextService) };
}

describe('WorkScheduleService.remove', () => {
  it('ignores people who have left', async () => {
    const { service, remove } = setup([{ isActive: false }]);
    await expect(service.remove('s1', hr, '')).resolves.toEqual({ success: true });
    expect(remove).toHaveBeenCalled();
  });

  it('is refused while someone active uses the schedule', async () => {
    const { service, remove } = setup([{ isActive: true }, { isActive: false }]);
    await expect(service.remove('s1', hr, '')).rejects.toThrow('1 employee(s) use this schedule');
    expect(remove).not.toHaveBeenCalled();
  });
});
