import { BadRequestException, HttpException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { KudosService } from './kudos.service';

const me = (employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', employeeId, role: 'EMPLOYEE' }) as JwtPayload;
const ann = { id: 'ann', firstName: 'Ann', lastName: 'Lee', avatarUrl: null, title: 'Engineer' };

function setup({ recipient = { id: 'ann' }, givenToday = 0 }: { recipient?: { id: string } | null; givenToday?: number } = {}) {
  const kudos = {
    count: jest.fn().mockResolvedValue(givenToday),
    create: jest.fn().mockResolvedValue({ id: 'k1', badge: 'TEAM_PLAYER', message: 'Thanks!', createdAt: new Date(), from: { ...ann, id: 'me' }, to: ann }),
  };
  const tx = { $executeRaw: jest.fn(), kudos };
  const prisma = {
    employee: { findFirst: jest.fn().mockResolvedValue(recipient) },
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    kudos,
  };
  return { service: new KudosService(prisma as unknown as PrismaService), prisma, kudos };
}

const dto = { toId: 'ann', badge: 'TEAM_PLAYER' as const, message: 'Thanks for the help!' };

describe('KudosService.give', () => {
  it('records kudos to an active colleague of the same company', async () => {
    const { service, prisma, kudos } = setup();
    await expect(service.give(dto, me())).resolves.toMatchObject({ id: 'k1', to: { name: 'Ann Lee' } });
    expect(prisma.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ann', orgId: 'o1', isActive: true } }));
    expect(kudos.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ orgId: 'o1', fromId: 'me', toId: 'ann' }) as object }));
  });

  it('refuses kudos to yourself', async () => {
    const { service, kudos } = setup();
    await expect(service.give({ ...dto, toId: 'me' }, me())).rejects.toThrow('yourself');
    expect(kudos.create).not.toHaveBeenCalled();
  });

  it('refuses someone of another company or no longer active', async () => {
    const { service, kudos } = setup({ recipient: null });
    await expect(service.give(dto, me())).rejects.toBeInstanceOf(BadRequestException);
    expect(kudos.create).not.toHaveBeenCalled();
  });

  it('refuses an account with no employee profile', async () => {
    const { service } = setup();
    await expect(service.give(dto, me(null))).rejects.toThrow('no employee profile');
  });

  it('refuses the 11th kudos of the company day with a 429', async () => {
    const { service, kudos } = setup({ givenToday: 10 });
    const err = await service.give(dto, me()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect(kudos.create).not.toHaveBeenCalled();
    expect(kudos.count).toHaveBeenCalledWith({ where: { fromId: 'me', createdAt: { gte: expect.any(Date) as Date, lt: expect.any(Date) as Date } } });
  });
});
