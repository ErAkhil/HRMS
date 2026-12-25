import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { PerformanceService } from './performance.service';

type Person = { id: string; orgId: string; managerId: string | null; dept: string; score: number | null };

// o1: boss manages ann and bob; cat and dan report to someone else. o2 is another company.
const PEOPLE: Person[] = [
  { id: 'boss', orgId: 'o1', managerId: null, dept: 'Ops', score: 80 },
  { id: 'ann', orgId: 'o1', managerId: 'boss', dept: 'Ops', score: 70 },
  { id: 'bob', orgId: 'o1', managerId: 'boss', dept: 'Sales', score: 85 },
  { id: 'cat', orgId: 'o1', managerId: 'other', dept: 'Ops', score: 99 },
  { id: 'dan', orgId: 'o1', managerId: 'other', dept: 'Sales', score: 50 },
  { id: 'eve', orgId: 'o2', managerId: 'boss', dept: 'Ops', score: 100 },
];

const as = (role: JwtPayload['role'], employeeId: string | null) => ({ sub: 'u', orgId: 'o1', employeeId, role }) as JwtPayload;
const nameOf = (p: Person) => `${p.id} X`;

function setup() {
  const inWhere = (p: Person, where: { orgId?: string; managerId?: string }) =>
    (where.orgId === undefined || p.orgId === where.orgId) && (where.managerId === undefined || p.managerId === where.managerId);

  const employeeFindMany = jest.fn((args: { where: { orgId?: string; managerId?: string }; select: { reviews?: unknown } }) => {
    const rows = PEOPLE.filter((p) => inWhere(p, args.where));
    if (!args.select.reviews) return Promise.resolve(rows.map((p) => ({ id: p.id })));
    return Promise.resolve(rows.map((p) => ({
      id: p.id, firstName: p.id, lastName: 'X', avatarUrl: null, title: 'Engineer',
      department: { name: p.dept },
      reviews: p.score === null ? [] : [{ score: p.score }],
    })));
  });

  const reviewFindMany = jest.fn((args: { where: { reviewee: { orgId: string } } }) =>
    Promise.resolve(PEOPLE.filter((p) => p.orgId === args.where.reviewee.orgId && p.score !== null).map((p) => ({
      revieweeId: p.id, score: p.score,
      reviewee: { id: p.id, firstName: p.id, lastName: 'X', avatarUrl: null, department: { name: p.dept } },
    }))));

  const goalFindMany = jest.fn().mockResolvedValue([]);
  const goalCount = jest.fn(({ where }: { where: { progress?: object } }) => Promise.resolve(where.progress ? 12 : 30));
  const prisma = {
    employee: { findMany: employeeFindMany },
    performanceReview: { findMany: reviewFindMany, count: jest.fn().mockResolvedValue(5) },
    goal: { findMany: goalFindMany, count: goalCount },
  };
  const service = new PerformanceService(prisma as unknown as PrismaService);
  return { service, employeeFindMany, reviewFindMany, goalFindMany, goalCount };
}

const o1 = PEOPLE.filter((p) => p.orgId === 'o1');
const o1Avg = Math.round((o1.reduce((s, p) => s + (p.score ?? 0), 0) / o1.length) * 10) / 10;

describe('PerformanceService.getAnalytics', () => {
  it('counts only people who are still active', async () => {
    const { service, reviewFindMany } = setup();
    await service.getAnalytics(as('HR_ADMIN', 'hr'));
    expect(reviewFindMany.mock.calls[0][0].where).toMatchObject({ reviewee: { orgId: 'o1', isActive: true } });
  });

  it('shows HR every name in their own company and nobody from another', async () => {
    const { service } = setup();
    const res = await service.getAnalytics(as('HR_ADMIN', 'hr'));
    expect(res.topPerformers.map((p) => p.id).sort()).toEqual(['ann', 'boss', 'bob', 'cat', 'dan'].sort());
    expect(res.departments.find((d) => d.name === 'Ops')?.topPerformer).toBe('cat X');
    expect(res.companyAvg).toBe(o1Avg);
    expect(JSON.stringify(res)).not.toContain('eve X');
  });

  it('limits a manager’s named lists to direct reports but keeps company-wide averages', async () => {
    const { service, employeeFindMany } = setup();
    const res = await service.getAnalytics(as('MANAGER', 'boss'));

    expect(employeeFindMany).toHaveBeenCalledWith({ where: { orgId: 'o1', managerId: 'boss' }, select: { id: true } });
    expect(res.topPerformers.map((p) => p.id)).toEqual(['bob', 'ann']);
    expect(res.departments.find((d) => d.name === 'Ops')).toMatchObject({ headcount: 3, topPerformer: 'ann X' });
    expect(res.departments.find((d) => d.name === 'Sales')).toMatchObject({ headcount: 2, avgScore: 67.5, topPerformer: 'bob X' });
    expect(res.companyAvg).toBe(o1Avg);
    expect(res.reviewedCount).toBe(5);
    expect(res.distribution.reduce((s, d) => s + d.count, 0)).toBe(5);

    const text = JSON.stringify(res);
    for (const p of PEOPLE.filter((x) => !['ann', 'bob'].includes(x.id))) expect(text).not.toContain(nameOf(p));
  });

  it('gives a manager without an employee profile the averages and no names', async () => {
    const { service, employeeFindMany } = setup();
    const res = await service.getAnalytics(as('MANAGER', null));
    expect(employeeFindMany).not.toHaveBeenCalled();
    expect(res.topPerformers).toEqual([]);
    expect(res.departments.every((d) => d.topPerformer === '—')).toBe(true);
    expect(res.companyAvg).toBe(o1Avg);
  });
});

describe('PerformanceService.getTeamSummary', () => {
  it('shows HR every name in their own company and nobody from another', async () => {
    const { service } = setup();
    const res = await service.getTeamSummary(as('HR_ADMIN', 'hr'));
    expect(res.teamMembers.map((m) => m.id).sort()).toEqual(['ann', 'boss', 'bob', 'cat', 'dan'].sort());
    expect(res.attentionEmployees.map((m) => m.name)).toEqual(['dan X', 'ann X']);
    expect(JSON.stringify(res)).not.toContain('eve X');
  });

  it('limits a manager’s named lists to direct reports but keeps company-wide averages', async () => {
    const { service } = setup();
    const res = await service.getTeamSummary(as('MANAGER', 'boss'));

    expect(res.teamMembers.map((m) => m.id).sort()).toEqual(['ann', 'bob']);
    expect(res.topPerformers.map((m) => m.id)).toEqual(['bob', 'ann']);
    expect(res.attentionEmployees).toEqual([{ name: 'ann X', score: 70, dept: 'Ops' }]);
    expect(res.avgScore).toBe(o1Avg);
    expect(res.distribution.reduce((s, d) => s + d.count, 0)).toBe(5);

    const text = JSON.stringify(res);
    for (const p of PEOPLE.filter((x) => !['ann', 'bob'].includes(x.id))) expect(text).not.toContain(nameOf(p));
  });

  it('gives a manager without an employee profile the averages and empty lists', async () => {
    const { service } = setup();
    const res = await service.getTeamSummary(as('MANAGER', null));
    expect(res).toMatchObject({ teamMembers: [], topPerformers: [], attentionEmployees: [], avgScore: o1Avg });
  });

  it('limits goals and their counts to the people the caller manages', async () => {
    const { service, goalFindMany, goalCount } = setup();
    const res = await service.getTeamSummary(as('MANAGER', 'boss'));
    const where = { employee: { orgId: 'o1', managerId: 'boss', isActive: true }, status: { not: 'COMPLETED' } };
    expect(goalFindMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(goalCount).toHaveBeenCalledWith({ where });
    expect(goalCount).toHaveBeenCalledWith({ where: { ...where, progress: { gte: 50 } } });
    expect(res).toMatchObject({ openGoals: 30, onTrackGoals: 12 });
  });

  it('gives no goals to a manager without an employee profile', async () => {
    const { service, goalFindMany, goalCount } = setup();
    await expect(service.getTeamSummary(as('MANAGER', null))).resolves.toMatchObject({ teamGoals: [], openGoals: 0, onTrackGoals: 0, memberCount: 0 });
    expect(goalFindMany).not.toHaveBeenCalled();
    expect(goalCount).not.toHaveBeenCalled();
  });

  it('counts everyone, also past the shortened lists', async () => {
    const { service, employeeFindMany } = setup();
    employeeFindMany.mockResolvedValue(Array.from({ length: 14 }, (_, i) => ({
      id: `p${i}`, firstName: 'P', lastName: String(i), avatarUrl: null, title: 'Engineer', department: { name: 'Ops' }, reviews: [{ score: 60 }],
    })));
    const res = await service.getTeamSummary(as('HR_ADMIN', 'hr'));
    expect([res.teamMembers.length, res.memberCount]).toEqual([10, 14]);
    expect([res.attentionEmployees.length, res.attentionCount]).toEqual([5, 14]);
  });

  it('keeps every query inside the caller’s company', async () => {
    const { service, employeeFindMany, reviewFindMany } = setup();
    await service.getTeamSummary(as('MANAGER', 'boss'));
    await service.getAnalytics(as('MANAGER', 'boss'));
    for (const [args] of employeeFindMany.mock.calls) expect(args.where.orgId).toBe('o1');
    for (const [args] of reviewFindMany.mock.calls) expect(args.where.reviewee.orgId).toBe('o1');
  });
});
