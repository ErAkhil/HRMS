import type { PrismaService } from '../prisma/prisma.service';
import { attendanceWatchers } from './attendance-audience';

type Manager = { userId: string; isActive: boolean; user: { role: string; isActive: boolean } } | null;

function prismaWith(manager: Manager, admins = ['hr', 'owner']) {
  const findFirst = jest.fn().mockResolvedValue({ userId: 'u-me', manager });
  const findMany = jest.fn().mockResolvedValue(admins.map((id) => ({ id })));
  return { prisma: { employee: { findFirst }, user: { findMany } } as unknown as PrismaService, findFirst, findMany };
}

describe('attendanceWatchers', () => {
  it('is the person, their active manager and the company’s admins, looked up within the company', async () => {
    const { prisma, findFirst, findMany } = prismaWith({ userId: 'u-boss', isActive: true, user: { role: 'MANAGER', isActive: true } });
    expect((await attendanceWatchers(prisma, 'o1', 'e1')).sort()).toEqual(['hr', 'owner', 'u-boss', 'u-me']);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'e1', orgId: 'o1' } }));
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ orgId: 'o1', isActive: true }) as unknown }));
  });

  it('leaves out a manager who has left or no longer holds the manager role', async () => {
    for (const manager of [
      { userId: 'u-boss', isActive: false, user: { role: 'MANAGER', isActive: true } },
      { userId: 'u-boss', isActive: true, user: { role: 'EMPLOYEE', isActive: true } },
      { userId: 'u-boss', isActive: true, user: { role: 'MANAGER', isActive: false } },
    ]) {
      const { prisma } = prismaWith(manager, []);
      expect(await attendanceWatchers(prisma, 'o1', 'e1')).toEqual(['u-me']);
    }
  });

  it('tells nobody about someone outside the company', async () => {
    const { prisma, findFirst } = prismaWith(null);
    findFirst.mockResolvedValue(null);
    expect(await attendanceWatchers(prisma, 'o1', 'e-other')).toEqual([]);
  });
});
