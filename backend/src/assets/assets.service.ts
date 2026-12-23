import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type AssetStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { assignRefusal, heldByFormer, returnRefusal, statusChangeRefusal } from './assets.logic';
import type { AssetStatusDto, AssetsQueryDto, AssignAssetDto, ReturnAssetDto, SaveAssetDto } from './dto/asset.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true, isActive: true } } as const;

type AssetRow = Prisma.AssetGetPayload<{ include: { assignedTo: typeof person } }>;

function present(asset: AssetRow) {
  return {
    ...asset,
    cost: asset.cost === null ? null : Number(asset.cost),
    purchaseDate: asset.purchaseDate ? asset.purchaseDate.toISOString().slice(0, 10) : null,
    heldByFormer: heldByFormer(asset),
  };
}

const isTagTaken = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

@Injectable()
export class AssetsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AssetsQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const where: Prisma.AssetWhereInput = { AND: [{ orgId: user.orgId }, ...this.filters(query)] };
    const [assets, total, groups, formerCount] = await Promise.all([
      this.prisma.asset.findMany({ where, include: { assignedTo: person }, orderBy: [{ tag: 'asc' }, { id: 'asc' }], ...window }),
      this.prisma.asset.count({ where }),
      this.prisma.asset.groupBy({ by: ['status'], where: { orgId: user.orgId }, _count: { _all: true } }),
      this.prisma.asset.count({ where: { orgId: user.orgId, status: 'ASSIGNED', assignedTo: { isActive: false } } }),
    ]);
    const counts: Record<AssetStatus, number> = { AVAILABLE: 0, ASSIGNED: 0, IN_REPAIR: 0, RETIRED: 0, LOST: 0 };
    for (const g of groups) counts[g.status] = g._count._all;
    return { items: assets.map(present), total, ...position, counts: { ...counts, heldByFormer: formerCount } };
  }

  private filters({ status, category, assignedTo, heldByFormer: former, search }: AssetsQueryDto): Prisma.AssetWhereInput[] {
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    return [
      ...(status ? [{ status }] : []),
      ...(category ? [{ category }] : []),
      ...(assignedTo ? [{ assignedToId: assignedTo }] : []),
      ...(former === 'true' ? [{ status: 'ASSIGNED' as const, assignedTo: { isActive: false } }] : []),
      ...words.map((word) => {
        const contains = { contains: word, mode: 'insensitive' as const };
        return {
          OR: [
            { tag: contains }, { name: contains }, { serialNumber: contains },
            { assignedTo: { firstName: contains } }, { assignedTo: { lastName: contains } },
          ],
        };
      }),
    ];
  }

  async mine(user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile is linked to your account');
    const assets = await this.prisma.asset.findMany({
      where: { orgId: user.orgId, assignedToId: user.employeeId, status: 'ASSIGNED' },
      include: { assignedTo: person },
      orderBy: [{ assignedAt: 'desc' }, { id: 'asc' }],
    });
    return assets.map(present);
  }

  async get(id: string, user: JwtPayload) {
    const asset = await this.prisma.asset.findFirst({
      where: { id, orgId: user.orgId },
      include: {
        assignedTo: person,
        history: { include: { employee: person }, orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }] },
      },
    });
    if (!asset) throw new NotFoundException('Asset not found');
    return { ...present(asset), history: asset.history };
  }

  async create(dto: SaveAssetDto, user: JwtPayload) {
    try {
      const asset = await this.prisma.asset.create({ data: { orgId: user.orgId, ...this.fields(dto) }, include: { assignedTo: person } });
      return present(asset);
    } catch (err) {
      if (isTagTaken(err)) throw new ConflictException(`Tag "${dto.tag.trim()}" is already used by another asset`);
      throw err;
    }
  }

  async update(id: string, dto: SaveAssetDto, user: JwtPayload) {
    await this.find(id, user);
    try {
      const asset = await this.prisma.asset.update({ where: { id }, data: this.fields(dto), include: { assignedTo: person } });
      return present(asset);
    } catch (err) {
      if (isTagTaken(err)) throw new ConflictException(`Tag "${dto.tag.trim()}" is already used by another asset`);
      throw err;
    }
  }

  async setStatus(id: string, { status }: AssetStatusDto, user: JwtPayload) {
    const asset = await this.find(id, user);
    const refusal = statusChangeRefusal(asset.status, status);
    if (refusal) throw new ConflictException(refusal);
    const { count } = await this.prisma.asset.updateMany({ where: { id, orgId: user.orgId, status: asset.status }, data: { status } });
    if (count === 0) throw new ConflictException('Asset changed while you were editing it; reload and try again');
    return this.get(id, user);
  }

  async assign(id: string, dto: AssignAssetDto, user: JwtPayload) {
    const asset = await this.find(id, user);
    const refusal = assignRefusal(asset.status);
    if (refusal) throw new ConflictException(refusal);
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, orgId: user.orgId, isActive: true },
      select: { id: true },
    });
    if (!employee) throw new BadRequestException('Choose an active employee of your company');

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.asset.updateMany({
        where: { id, orgId: user.orgId, status: 'AVAILABLE' },
        data: { status: 'ASSIGNED', assignedToId: employee.id, assignedAt: new Date() },
      });
      if (count === 0) throw new ConflictException('Asset was just assigned or changed by someone else');
      await tx.assetAssignment.create({ data: { assetId: id, employeeId: employee.id, notes: dto.notes?.trim() || null } });
    });
    return this.get(id, user);
  }

  async returnAsset(id: string, dto: ReturnAssetDto, user: JwtPayload) {
    const asset = await this.find(id, user);
    const refusal = returnRefusal(asset.status);
    if (refusal) throw new ConflictException(refusal);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.asset.updateMany({
        where: { id, orgId: user.orgId, status: 'ASSIGNED', assignedToId: asset.assignedToId },
        data: { status: dto.nextStatus ?? 'AVAILABLE', assignedToId: null, assignedAt: null },
      });
      if (count === 0) throw new ConflictException('Asset was just returned or changed by someone else');
      await tx.assetAssignment.updateMany({
        where: { assetId: id, returnedAt: null },
        data: { returnedAt: new Date(), condition: dto.condition?.trim() || null },
      });
    });
    return this.get(id, user);
  }

  private async find(id: string, user: JwtPayload) {
    const asset = await this.prisma.asset.findFirst({ where: { id, orgId: user.orgId }, select: { id: true, status: true, assignedToId: true } });
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  private fields(dto: SaveAssetDto) {
    return {
      tag: dto.tag.trim(),
      name: dto.name.trim(),
      category: dto.category,
      serialNumber: dto.serialNumber?.trim() || null,
      purchaseDate: dto.purchaseDate ? new Date(`${dto.purchaseDate.slice(0, 10)}T00:00:00.000Z`) : null,
      cost: dto.cost ?? null,
      notes: dto.notes?.trim() || null,
    };
  }
}
