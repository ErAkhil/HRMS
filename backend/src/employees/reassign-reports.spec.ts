import type { Prisma } from '@prisma/client';
import { setup, type Setup } from './employees.mock-spec';
import { managerOnReturn, reassignReports, reassignmentAudit, systemActor } from './reassign-reports';

const run = (s: Setup, departingId: string, reassignTo?: string | null, leaving?: string[]) =>
  reassignReports(s.tx as unknown as Prisma.TransactionClient, 'o1', s.table[departingId], reassignTo, leaving);
const movedTo = (s: Setup) => (s.tx.employee.updateMany.mock.calls as [{ where: { id: { in: string[] } }; data: { managerId: string | null } }][])
  .map(([args]) => [args.where.id.in, args.data.managerId]);

describe('reassignReports', () => {
  const team = () => {
    const s = setup();
    s.table.e1.managerId = 'm1';
    s.table.e2.managerId = 'm1';
    return s;
  };

  it('returns null and writes nothing when the person manages nobody active', async () => {
    const s = setup();
    s.table.gone.managerId = 'e1';
    await expect(run(s, 'e1')).resolves.toBeNull();
    expect(s.tx.employee.updateMany).not.toHaveBeenCalled();
  });

  it('by default moves reports up to the leaver\'s own manager', async () => {
    const s = team();
    const result = await run(s, 'm1');
    expect(movedTo(s)).toEqual([[['e1', 'e2'], 'top']]);
    expect(result).toMatchObject({ automatic: true, manager: { id: 'top' } });
    expect(reassignmentAudit(result!).details).toBe('Automatically, because m1 L left. Reports to top L: e1 L, e2 L');
  });

  it('skips past managers leaving in the same batch, and does not move people who are leaving too', async () => {
    const s = team();
    s.table.m1.managerId = 'mid';
    s.table.mid = { ...s.table.e1, id: 'mid', firstName: 'mid', managerId: 'top' };
    await run(s, 'm1', undefined, ['m1', 'mid', 'e2']);
    expect(movedTo(s)).toEqual([[['e1'], 'top']]);
  });

  it('leaves them without a manager when everyone above is leaving', async () => {
    const s = team();
    await run(s, 'm1', undefined, ['m1', 'top']);
    expect(movedTo(s)).toEqual([[['e1', 'e2'], null]]);
  });

  it('passes on a refusal for an explicit choice instead of falling back', async () => {
    const s = team();
    await expect(run(s, 'm1', 'gone')).rejects.toThrow(/active/);
    await expect(run(s, 'm1', 'top', ['m1', 'top'])).rejects.toThrow(/staying/);
    expect(s.tx.employee.updateMany).not.toHaveBeenCalled();
  });

  it('names a scheduled job as the actor of its audit entries', () => {
    expect(systemActor('o9')).toMatchObject({ sub: 'system', orgId: 'o9' });
  });
});

describe('managerOnReturn', () => {
  const back = (s: Setup, id: string) => managerOnReturn(s.tx as unknown as Prisma.TransactionClient, 'o1', s.table[id]);

  it('keeps an active manager, and writes nothing for someone without one', async () => {
    const s = setup();
    await expect(back(s, 'm1')).resolves.toBeNull();
    await expect(back(s, 'e1')).resolves.toBeNull();
    expect(s.tx.employee.updateMany).not.toHaveBeenCalled();
  });

  it("moves them up past a manager who left, to that manager's active manager", async () => {
    const s = setup();
    s.table.e1.managerId = 'gone';
    s.table.gone.managerId = 'top';
    await expect(back(s, 'e1')).resolves.toMatchObject({ from: 'gone', manager: { id: 'top' } });
    expect(s.tx.employee.updateMany).toHaveBeenCalledWith({ where: { id: 'e1', orgId: 'o1' }, data: { managerId: 'top' } });
  });

  it('leaves them without a manager when nobody active is above', async () => {
    const s = setup();
    s.table.e1.managerId = 'gone';
    await expect(back(s, 'e1')).resolves.toEqual({ from: 'gone', manager: null });
    expect(s.tx.employee.updateMany).toHaveBeenCalledWith({ where: { id: 'e1', orgId: 'o1' }, data: { managerId: null } });
  });
});
