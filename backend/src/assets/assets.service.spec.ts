import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { AssetsService } from './assets.service';

const hr = { sub: 'u1', orgId: 'o1', employeeId: 'hr1', role: 'HR_ADMIN' } as JwtPayload;
const row = { id: 'a1', tag: 'LAP-1', status: 'AVAILABLE', cost: '1200.50', purchaseDate: null, assignedTo: null, history: [] };

function setup(found: { id: string; status: string; assignedToId: string | null } | null, opts: { employee?: object | null; updated?: number } = {}) {
  const asset = {
    findFirst: jest.fn().mockImplementation((args: { select?: object }) => Promise.resolve(args.select ? found : found && row)),
    findMany: jest.fn().mockResolvedValue([row]),
    count: jest.fn().mockResolvedValue(1),
    groupBy: jest.fn().mockResolvedValue([{ status: 'ASSIGNED', _count: { _all: 4 } }]),
    updateMany: jest.fn().mockResolvedValue({ count: opts.updated ?? 1 }),
    create: jest.fn(),
    update: jest.fn(),
  };
  const assetAssignment = { create: jest.fn(), updateMany: jest.fn() };
  const employee = { findFirst: jest.fn().mockResolvedValue(opts.employee === undefined ? { id: 'e2' } : opts.employee) };
  const prisma = { asset, assetAssignment, employee, $transaction: jest.fn() };
  prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => unknown) => fn(prisma));
  return { service: new AssetsService(prisma as unknown as PrismaService), asset, assetAssignment, employee };
}

describe('AssetsService', () => {
  it('lists only the caller’s company and counts by status over the whole company', async () => {
    const { service, asset } = setup(null);
    const result = await service.list({ status: 'AVAILABLE', page: 2 }, hr);
    expect(asset.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [{ orgId: 'o1' }, { status: 'AVAILABLE' }] }, skip: 25 }));
    expect(asset.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1' } }));
    expect(result.counts).toMatchObject({ ASSIGNED: 4, AVAILABLE: 0, heldByFormer: 1 });
    expect(result.items[0]).toMatchObject({ cost: 1200.5, heldByFormer: false });
  });

  it('filters assets held by former employees', async () => {
    const { service, asset } = setup(null);
    await service.list({ heldByFormer: 'true' }, hr);
    expect(asset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [{ orgId: 'o1' }, { status: 'ASSIGNED', assignedTo: { isActive: false } }] },
    }));
  });

  it('refuses "my assets" without an employee profile', async () => {
    const { service } = setup(null);
    await expect(service.mine({ ...hr, employeeId: null })).rejects.toThrow(BadRequestException);
  });

  it('does not find an asset of another company', async () => {
    const { service, asset } = setup(null);
    await expect(service.get('a1', hr)).rejects.toThrow(NotFoundException);
    expect(asset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'a1', orgId: 'o1' } }));
  });

  it('assigns an available asset to an active colleague in one guarded transaction', async () => {
    const { service, asset, assetAssignment, employee } = setup({ id: 'a1', status: 'AVAILABLE', assignedToId: null });
    await service.assign('a1', { employeeId: 'e2', notes: ' new joiner ' }, hr);
    expect(employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'e2', orgId: 'o1', isActive: true } }));
    expect(asset.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'a1', orgId: 'o1', status: 'AVAILABLE' } }));
    expect(assetAssignment.create).toHaveBeenCalledWith({ data: { assetId: 'a1', employeeId: 'e2', notes: 'new joiner' } });
  });

  it.each(['ASSIGNED', 'IN_REPAIR', 'RETIRED', 'LOST'])('refuses to assign an asset that is %s', async (status) => {
    const { service, asset } = setup({ id: 'a1', status, assignedToId: null });
    await expect(service.assign('a1', { employeeId: 'e2' }, hr)).rejects.toThrow(ConflictException);
    expect(asset.updateMany).not.toHaveBeenCalled();
  });

  it('refuses an employee from another company (or a deactivated one)', async () => {
    const { service, asset } = setup({ id: 'a1', status: 'AVAILABLE', assignedToId: null }, { employee: null });
    await expect(service.assign('a1', { employeeId: 'other-org' }, hr)).rejects.toThrow(BadRequestException);
    expect(asset.updateMany).not.toHaveBeenCalled();
  });

  it('lets only one of two clicks assign', async () => {
    const { service, assetAssignment } = setup({ id: 'a1', status: 'AVAILABLE', assignedToId: null }, { updated: 0 });
    await expect(service.assign('a1', { employeeId: 'e2' }, hr)).rejects.toThrow(ConflictException);
    expect(assetAssignment.create).not.toHaveBeenCalled();
  });

  it('returns an asset, closing the open assignment with its condition', async () => {
    const { service, asset, assetAssignment } = setup({ id: 'a1', status: 'ASSIGNED', assignedToId: 'e2' });
    await service.returnAsset('a1', { condition: 'Scratched lid', nextStatus: 'IN_REPAIR' }, hr);
    expect(asset.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', orgId: 'o1', status: 'ASSIGNED', assignedToId: 'e2' },
      data: { status: 'IN_REPAIR', assignedToId: null, assignedAt: null },
    });
    expect(assetAssignment.updateMany).toHaveBeenCalledWith({
      where: { assetId: 'a1', returnedAt: null },
      data: { returnedAt: expect.any(Date) as Date, condition: 'Scratched lid' },
    });
  });

  it('refuses to retire an assigned asset', async () => {
    const { service, asset } = setup({ id: 'a1', status: 'ASSIGNED', assignedToId: 'e2' });
    await expect(service.setStatus('a1', { status: 'RETIRED' }, hr)).rejects.toThrow(/Return the asset/);
    expect(asset.updateMany).not.toHaveBeenCalled();
  });

  it('turns a duplicate tag into a friendly 409', async () => {
    const { service, asset } = setup(null);
    asset.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.create({ tag: ' LAP-1 ', name: 'Laptop', category: 'LAPTOP' }, hr)).rejects.toThrow('Tag "LAP-1" is already used by another asset');
  });
});
