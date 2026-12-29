import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { OfficeLocationService } from './office-location.service';

const row = {
  id: 'loc1', orgId: 'o1', name: 'Chandigarh', address: 'Sector 17', latitude: 30.7, longitude: 76.7, radiusMeters: 500, isActive: true,
  state: 'Punjab', ptMonthly: new Prisma.Decimal(200), ptFebruary: new Prisma.Decimal(300), createdAt: new Date(), updatedAt: new Date(),
};

function setup(found = row) {
  const update = jest.fn(({ data }: { data: object }) => Promise.resolve({ ...found, ...data }));
  const prisma = { officeLocation: { findUnique: jest.fn().mockResolvedValue(found), findMany: jest.fn().mockResolvedValue([found]), findFirst: jest.fn().mockResolvedValue(null), update } };
  return { service: new OfficeLocationService(prisma as unknown as PrismaService), update };
}

describe('OfficeLocationService professional tax', () => {
  it('returns the amounts as numbers', async () => {
    const [loc] = await setup().service.getOfficeLocations('o1');
    expect(loc).toMatchObject({ state: 'Punjab', ptMonthly: 200, ptFebruary: 300 });
  });

  it('saves state and amounts, clears February with null and leaves out what is not sent', async () => {
    const { service, update } = setup();
    await service.updateOfficeLocation('loc1', 'o1', { state: 'Chandigarh', ptMonthly: 0, ptFebruary: null });
    expect(update.mock.calls[0][0].data).toMatchObject({ state: 'Chandigarh', ptMonthly: 0, ptFebruary: null });
    await service.updateOfficeLocation('loc1', 'o1', { name: 'HQ' });
    expect(update.mock.calls[1][0].data).toMatchObject({ state: undefined, ptMonthly: undefined, ptFebruary: undefined });
  });

  it('refuses an office of another company', async () => {
    const { service, update } = setup();
    await expect(service.updateOfficeLocation('loc1', 'o2', { ptMonthly: 200 })).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });
});
