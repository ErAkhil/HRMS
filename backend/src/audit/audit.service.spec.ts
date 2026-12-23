import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { PrismaService } from '../prisma/prisma.service';
import { AuditService } from './audit.service';
import { GetAuditLogsDto } from './dto/get-audit-logs.dto';

function setup() {
  const findMany = jest.fn().mockResolvedValue([{ id: 'a1', createdAt: new Date('2026-12-01T10:00:00Z') }]);
  const count = jest.fn().mockResolvedValue(1234);
  const prisma = { auditLog: { findMany, count } } as unknown as PrismaService;
  return { service: new AuditService(prisma), findMany, count };
}

async function bothWheres(filters?: { from?: string; to?: string; type?: string }) {
  const { service, findMany, count } = setup();
  await service.getLogs('o1', filters);
  await expect(service.countLogs('o1', filters)).resolves.toEqual({ count: 1234 });
  const [[list]] = findMany.mock.calls as [[{ where: unknown; orderBy: unknown; take: number }]];
  const [[counted]] = count.mock.calls as [[{ where: unknown }]];
  expect(counted.where).toEqual(list.where);
  expect(list.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  return list.where;
}

describe('AuditService list and count', () => {
  it('use the same filter: the company, whole UTC days and the action type', async () => {
    await expect(bothWheres({ from: '2026-12-01', to: '2026-12-31', type: 'Claim' })).resolves.toEqual({
      orgId: 'o1',
      createdAt: { gte: new Date('2026-12-01T00:00:00.000Z'), lt: new Date('2027-01-01T00:00:00.000Z') },
      action: { startsWith: 'claim' },
    });
  });

  it('stay in the company with no filters or with "All"', async () => {
    await expect(bothWheres()).resolves.toEqual({ orgId: 'o1' });
    await expect(bothWheres({ type: 'All' })).resolves.toEqual({ orgId: 'o1' });
  });

  it('apply a range that has only one end', async () => {
    await expect(bothWheres({ from: '2026-12-05' })).resolves.toEqual({ orgId: 'o1', createdAt: { gte: new Date('2026-12-05T00:00:00.000Z') } });
    await expect(bothWheres({ to: '2026-12-05' })).resolves.toEqual({ orgId: 'o1', createdAt: { lt: new Date('2026-12-06T00:00:00.000Z') } });
  });

  it('returns dates as text', async () => {
    const { service } = setup();
    await expect(service.getLogs('o1')).resolves.toEqual([{ id: 'a1', createdAt: '2026-12-01T10:00:00.000Z' }]);
  });
});

describe('GetAuditLogsDto', () => {
  const failing = async (query: Record<string, unknown>) => (await validate(plainToInstance(GetAuditLogsDto, query))).map((e) => e.property);

  it('accepts days and a type', async () => {
    expect(await failing({ from: '2026-12-01', to: '2026-12-31', type: 'claim' })).toEqual([]);
  });

  it('rejects a full timestamp, which would otherwise make an invalid end date', async () => {
    expect(await failing({ to: '2026-12-31T10:00:00Z' })).toEqual(['to']);
    expect(await failing({ from: 'yesterday' })).toEqual(['from']);
    expect(await failing({ type: 'x'.repeat(51) })).toEqual(['type']);
  });
});
