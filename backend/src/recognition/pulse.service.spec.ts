import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { PulseService } from './pulse.service';
import { NOT_ENOUGH_RESPONSES } from './pulse.logic';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', employeeId, role }) as JwtPayload;
const open = { id: 's1', title: 'Pulse', question: 'Q?', kind: 'ENPS', opensAt: new Date(Date.now() - 1000), closesAt: new Date(Date.now() + 86_400_000), createdAt: new Date() };

function setup({ survey = open, responses = 5, transaction = jest.fn().mockResolvedValue([]) }: { survey?: typeof open | null; responses?: number; transaction?: jest.Mock } = {}) {
  const prisma = {
    pulseSurvey: { findFirst: jest.fn().mockResolvedValue(survey), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    pulseParticipation: { create: jest.fn().mockReturnValue('participation'), count: jest.fn().mockResolvedValue(responses) },
    pulseResponse: {
      create: jest.fn().mockReturnValue('response'),
      count: jest.fn().mockResolvedValue(responses),
      aggregate: jest.fn().mockResolvedValue({ _avg: { score: 8.25 } }),
      groupBy: jest.fn().mockResolvedValue([{ score: 10, _count: { _all: 3 } }, { score: 5, _count: { _all: 1 } }]),
      findMany: jest.fn().mockResolvedValue([{ comment: 'Great team' }]),
    },
    employee: { count: jest.fn().mockResolvedValue(10) },
    organization: { findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
    $transaction: transaction,
  };
  return { service: new PulseService(prisma as unknown as PrismaService), prisma };
}

describe('PulseService.respond', () => {
  it('stores participation and an unlinked response in one transaction', async () => {
    const { service, prisma } = setup();
    await service.respond('s1', { score: 9, comment: 'Nice' }, as('EMPLOYEE'));
    expect(prisma.$transaction).toHaveBeenCalledWith(['participation', 'response']);
    const data = (prisma.pulseResponse.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data;
    expect(data).not.toHaveProperty('employeeId');
    expect(data).toMatchObject({ surveyId: 's1', score: 9, comment: 'Nice', day: expect.any(Date) as Date });
  });

  it('refuses a second answer', async () => {
    const duplicate = new Prisma.PrismaClientKnownRequestError('Unique constraint', { code: 'P2002', clientVersion: 'x' });
    const { service } = setup({ transaction: jest.fn().mockRejectedValue(duplicate) });
    await expect(service.respond('s1', { score: 9 }, as('EMPLOYEE'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses a score outside the survey kind', async () => {
    const { service, prisma } = setup({ survey: { ...open, kind: 'RATING' } });
    await expect(service.respond('s1', { score: 9 }, as('EMPLOYEE'))).rejects.toThrow('from 1 to 5');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a closed survey and a survey of another company', async () => {
    await expect(setup({ survey: { ...open, closesAt: new Date(Date.now() - 1) } }).service.respond('s1', { score: 9 }, as('EMPLOYEE'))).rejects.toThrow('closed');
    const other = setup({ survey: null });
    await expect(other.service.respond('s1', { score: 9 }, as('EMPLOYEE'))).rejects.toBeInstanceOf(NotFoundException);
    expect(other.prisma.pulseSurvey.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's1', orgId: 'o1' } }));
  });
});

describe('PulseService.results', () => {
  it('hides everything below 3 responses', async () => {
    const { service, prisma } = setup({ responses: 2 });
    const result = await service.results('s1', {}, as('HR_ADMIN'));
    expect(result).toMatchObject({ enough: false, message: NOT_ENOUGH_RESPONSES, responseCount: 2 });
    expect(result).not.toHaveProperty('average');
    expect(result).not.toHaveProperty('comments');
    expect(prisma.pulseResponse.findMany).not.toHaveBeenCalled();
    expect(prisma.pulseResponse.groupBy).not.toHaveBeenCalled();
  });

  it('shows totals, eNPS and comments in text order from 3 responses', async () => {
    const { service, prisma } = setup({ responses: 4 });
    const result = await service.results('s1', {}, as('HR_ADMIN'));
    expect(result).toMatchObject({ enough: true, average: 8.3, enps: 50, participationRate: 40, comments: { items: ['Great team'], total: 4 } });
    expect(prisma.pulseResponse.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: { comment: true }, orderBy: [{ comment: 'asc' }, { id: 'asc' }] }));
  });
});
