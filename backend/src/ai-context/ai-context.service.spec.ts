import type { AttendanceService } from '../attendance/attendance.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { LeaveBalanceService } from '../leave/leave-balance.service';
import type { PrismaService } from '../prisma/prisma.service';
import { TasksService } from '../tasks/tasks.service';
import { AiContextService } from './ai-context.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE', email: 'a@x.com' } as JwtPayload;
const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

describe('overdue tasks', () => {
  // 01:30 on the 24th in India, still the 23rd in UTC.
  beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-12-23T20:00:00Z') }); });
  afterEach(() => { jest.useRealTimers(); });

  const count = jest.fn().mockResolvedValue(0);
  const prisma = {
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    employee: { findFirst: jest.fn().mockResolvedValue(null) },
    task: { count, findMany: jest.fn().mockResolvedValue([{ status: 'TODO', dueDate: day('2026-12-24') }, { status: 'TODO', dueDate: day('2026-12-23') }]) },
  } as unknown as PrismaService;
  const service = new AiContextService(
    prisma,
    { forEmployee: jest.fn().mockResolvedValue([]) } as unknown as LeaveBalanceService,
    { getMyTodayStatus: jest.fn().mockResolvedValue(null) } as unknown as AttendanceService,
  );

  it('count from the day after they are due, in the company’s time zone', async () => {
    expect((await service.getInsights(user)).overdueTasks).toBe(1);
    const context = await service.getContext(user);
    expect(context).toContain('Overdue tasks: 1');
    expect(context).toContain('December 24, 2026');
  });

  it('are counted the same way in the task summary', async () => {
    await new TasksService(prisma).getSummary(user);
    expect(count).toHaveBeenCalledWith({ where: { AND: [expect.anything(), expect.anything(), { dueDate: { lt: day('2026-12-24') } }] } });
  });
});
