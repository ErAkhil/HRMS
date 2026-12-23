import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { toDate } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';
import { OrgSettingsService } from './org-settings.service';

const hr = { sub: 'u1', orgId: 'o1', role: 'HR_ADMIN' } as JwtPayload;

function setup() {
  const org = { timezone: 'Asia/Kolkata', workDays: [1, 2, 3, 4, 5], hrEmail: null };
  // Monday 28 December to Sunday 3 January, and one half day on Saturday 2 January.
  const leave = [
    { id: 'week', startDate: toDate('2026-12-28'), endDate: toDate('2027-01-03'), halfDay: false, days: 4 },
    { id: 'half', startDate: toDate('2027-01-02'), endDate: toDate('2027-01-02'), halfDay: true, days: 0 },
  ];
  const find = jest.fn<Promise<typeof leave>, [{ where: object }]>(() => Promise.resolve(leave));
  const tx = {
    organization: {
      update: ({ data }: { data: Partial<typeof org> }) => Promise.resolve({ ...Object.assign(org, data) }),
      findUniqueOrThrow: () => Promise.resolve(org),
    },
    leaveRequest: {
      findMany: find,
      update: ({ where, data }: { where: { id: string }; data: { days: number } }) => Promise.resolve(Object.assign(leave.find((l) => l.id === where.id)!, data)),
    },
    holiday: { findMany: () => Promise.resolve([{ date: toDate('2027-01-01') }]) },
  };
  const prisma = {
    organization: { findUnique: () => Promise.resolve({ ...org }) },
    $transaction: (run: (t: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as PrismaService;
  return { leave, find, service: new OrgSettingsService(prisma, { log: () => Promise.resolve() } as unknown as AuditService) };
}

describe('OrgSettingsService.update', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('counts current and coming leave again when the work week changes', async () => {
    const { service, leave, find } = setup();
    await service.update({ workDays: [1, 2, 3, 4, 5, 6] }, hr, '');
    expect(leave.map((l) => l.days)).toEqual([5, 0.5]);
    expect(find.mock.calls[0][0].where).toMatchObject({ employee: { orgId: 'o1' }, endDate: { gte: toDate('2026-12-23') } });
  });

  it('leaves leave alone when the week stays the same', async () => {
    const { service, find } = setup();
    await service.update({ workDays: [5, 4, 3, 2, 1], hrEmail: 'hr@x.com' }, hr, '');
    expect(find).not.toHaveBeenCalled();
  });
});
