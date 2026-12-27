import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { countExits, EXIT_TASKS, parseExitTasks } from './exit-checklist.logic';
import { ExitChecklistService } from './exit-checklist.service';
import { offboardableEmployees } from './offboarding-scope';

const as = (role: JwtPayload['role']) => ({ sub: 'u1', orgId: 'o1', employeeId: 'e1', role }) as JwtPayload;
const ticked = (...ids: number[]) => EXIT_TASKS.map((t) => ({ ...t, done: ids.includes(t.id) }));

describe('parseExitTasks', () => {
  it('has every task open without a stored checklist', () => {
    expect(parseExitTasks(undefined)).toEqual(ticked());
    expect(parseExitTasks([])).toEqual(ticked());
  });

  it('applies stored ticks and ignores tasks that do not exist', () => {
    expect(parseExitTasks([{ id: 3, title: 'Exit Interview', done: true }, { id: 9, title: 'Old', done: true }])).toEqual(ticked(3));
  });
});

describe('countExits', () => {
  it('counts each open task on its own', () => {
    expect(countExits([ticked(), ticked(1), ticked(1, 2, 3, 4)])).toEqual({ assetsPending: 1, exitInterviews: 2, completed: 1 });
    expect(countExits([])).toEqual({ assetsPending: 0, exitInterviews: 0, completed: 0 });
  });
});

describe('ExitChecklistService', () => {
  function setup(employee: { id: string } | null, stored: unknown = []) {
    const calls: string[] = [];
    const tx = {
      exitChecklist: {
        createMany: jest.fn(() => { calls.push('create'); return Promise.resolve({ count: 1 }); }),
        update: jest.fn(() => { calls.push('update'); return Promise.resolve({}); }),
      },
      $queryRaw: jest.fn((sql: TemplateStringsArray) => {
        calls.push(sql.join('?').includes('FOR UPDATE') ? 'lock' : 'read');
        return Promise.resolve([{ tasks: stored }]);
      }),
    };
    const findFirst = jest.fn().mockResolvedValue(employee);
    const findMany = jest.fn();
    const organization = { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) };
    const prisma = { employee: { findFirst, findMany }, organization, $transaction: (run: (t: typeof tx) => unknown) => run(tx) };
    return { service: new ExitChecklistService(prisma as unknown as PrismaService), findFirst, findMany, tx, calls };
  }

  it('ticks a task on top of what the locked row holds', async () => {
    const { service, tx, calls } = setup({ id: 'e2' }, ticked(1));
    await expect(service.toggleTask('e2', 3, true, as('HR_ADMIN'))).resolves.toMatchObject({ tasks: ticked(1, 3), completed: 2, pending: 2 });
    expect(calls).toEqual(['create', 'lock', 'update']);
    expect(tx.exitChecklist.createMany).toHaveBeenCalledWith({ data: [{ employeeId: 'e2' }], skipDuplicates: true });
    expect(tx.exitChecklist.update).toHaveBeenCalledWith({ where: { employeeId: 'e2' }, data: { tasks: ticked(1, 3) } });
  });

  it('only reaches people being offboarded whom this user may offboard', async () => {
    const { service, findFirst, calls } = setup(null);
    await expect(service.toggleTask('e2', 1, true, as('MANAGER'))).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [offboardableEmployees(as('MANAGER')), { id: 'e2', exitReason: { not: null } }] },
    }));
    expect(calls).toEqual([]);
  });

  it('refuses employees and unknown tasks', async () => {
    const { service, findFirst } = setup({ id: 'e2' });
    await expect(service.toggleTask('e2', 1, true, as('EMPLOYEE'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.toggleTask('e2', 99, true, as('HR_ADMIN'))).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('marks which records this user may tick and send reminders for', async () => {
    const { service, findMany } = setup(null);
    const emp = { firstName: 'A', lastName: 'B', avatarUrl: null, title: 'Dev', department: null, endDate: new Date(), exitReason: 'Resignation' };
    findMany
      .mockResolvedValueOnce([{ ...emp, id: 'mine', exitChecklist: null }, { ...emp, id: 'other', exitChecklist: { tasks: ticked(2) } }])
      .mockResolvedValueOnce([{ id: 'mine' }])
      .mockResolvedValueOnce([{ id: 'mine' }, { id: 'other' }]);
    const records = await service.getRecords(as('HR_ADMIN'));
    expect(records.map((r) => [r.id, r.canEdit, r.canRemind, r.tasks])).toEqual([['mine', true, true, ticked()], ['other', false, true, ticked(2)]]);
  });

  it('keeps the reason and checklist of people outside a manager’s team private', async () => {
    const { service, findMany } = setup(null);
    const emp = { firstName: 'A', lastName: 'B', avatarUrl: null, title: 'Dev', department: null, endDate: new Date(), exitReason: 'Termination', exitChecklist: { tasks: ticked(2) } };
    findMany
      .mockResolvedValueOnce([{ ...emp, id: 'mine' }, { ...emp, id: 'other' }])
      .mockResolvedValueOnce([{ id: 'mine' }])
      .mockResolvedValueOnce([{ id: 'mine' }]);
    const records = await service.getRecords(as('MANAGER'));
    expect(records.map((r) => [r.id, r.name, r.reason, r.tasks])).toEqual([['mine', 'A B', 'Termination', ticked(2)], ['other', 'A B', null, []]]);
  });
});
