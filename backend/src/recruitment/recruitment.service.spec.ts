import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { AddCandidateDto } from './dto/add-candidate.dto';
import { CreateJobDto } from './dto/create-job.dto';
import { ListCandidatesDto } from './dto/list-candidates.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { RecruitmentController } from './recruitment.controller';
import { RecruitmentService } from './recruitment.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'HR_ADMIN' } as JwtPayload;
const row = {
  id: 'j1', orgId: 'o1', title: 'Engineer', department: 'Engineering', location: 'Remote', type: 'Full-time',
  description: null, requirements: null, isActive: true, postedAt: new Date('2026-12-01'), closedAt: null, _count: { candidates: 2 },
};

function setup(job: { id?: string; isActive: boolean } | null, moved = 1, twin: unknown = null) {
  const jobPosting = {
    findFirst: jest.fn().mockResolvedValue(job && { id: 'j1', ...job }),
    create: jest.fn().mockResolvedValue(row),
    update: jest.fn().mockResolvedValue(row),
  };
  const candidate = {
    create: jest.fn().mockResolvedValue({ id: 'c1' }),
    updateMany: jest.fn().mockResolvedValue({ count: moved }),
    findMany: jest.fn().mockResolvedValue([]),
    groupBy: jest.fn().mockResolvedValue([{ stage: 'APPLIED', _count: { _all: 40 } }, { stage: 'REJECTED', _count: { _all: 3 } }]),
    findFirst: jest.fn().mockResolvedValue(twin),
  };
  const tx = { $executeRaw: jest.fn(), candidate };
  const prisma = { jobPosting, candidate, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) };
  const service = new RecruitmentService(prisma as unknown as PrismaService);
  return { service, jobPosting, candidate, tx };
}

const updated = (mock: jest.Mock) => (mock.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data;

describe('job postings', () => {
  it('are only for HR and super admins, like the menu', () => {
    expect(Reflect.getMetadata(ROLES_KEY, RecruitmentController)).toEqual(['HR_ADMIN', 'SUPER_ADMIN']);
  });

  it('are created in the company of the person posting', async () => {
    const { service, jobPosting } = setup(null);
    await service.createJob({ title: 'Engineer', department: 'Engineering', location: 'Remote', type: 'Full-time', description: '' }, user);
    expect(updated(jobPosting.create)).toMatchObject({ orgId: 'o1', title: 'Engineer', description: null });
  });

  it('of another company cannot be changed', async () => {
    const { service, jobPosting } = setup(null);
    await expect(service.updateJob('foreign', { title: 'X' }, user)).rejects.toBeInstanceOf(NotFoundException);
    expect(jobPosting.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'foreign', orgId: 'o1' } }));
    expect(jobPosting.update).not.toHaveBeenCalled();
  });

  it('record when they close and forget it when they reopen', async () => {
    const closing = setup({ isActive: true });
    await closing.service.updateJob('j1', { isActive: false }, user);
    expect(updated(closing.jobPosting.update)).toEqual({ isActive: false, closedAt: expect.any(Date) as Date });

    const reopening = setup({ isActive: false });
    await reopening.service.updateJob('j1', { isActive: true }, user);
    expect(updated(reopening.jobPosting.update)).toEqual({ isActive: true, closedAt: null });
  });

  it('keep the original closing date when closed twice', async () => {
    const { service, jobPosting } = setup({ isActive: false });
    await service.updateJob('j1', { isActive: false, title: 'New' }, user);
    expect(updated(jobPosting.update)).toEqual({ title: 'New' });
  });
});

describe('job validation', () => {
  const errors = async (cls: ClassConstructor<object>, body: object) =>
    (await validate(plainToInstance(cls, body))).map((e) => e.property);
  const valid = { title: 'Engineer', department: 'Engineering', location: 'Remote', type: 'Full-time' };

  it('needs real text and a known type', async () => {
    expect(await errors(CreateJobDto, valid)).toEqual([]);
    expect(await errors(CreateJobDto, { ...valid, title: '   ', type: 'Gig' })).toEqual(['title', 'type']);
  });

  it('lets an edit send any part, but not null for a required field', async () => {
    expect(await errors(UpdateJobDto, { isActive: false })).toEqual([]);
    expect(await errors(UpdateJobDto, { description: null })).toEqual([]);
    expect((await errors(UpdateJobDto, { title: null, isActive: null })).sort()).toEqual(['isActive', 'title']);
  });
});

describe('candidates', () => {
  const dto = { jobId: 'j1', name: 'A', email: 'a@b.co' };

  it('are refused on a closed job', async () => {
    const { service, candidate } = setup({ isActive: false });
    await expect(service.addCandidate(dto, user)).rejects.toBeInstanceOf(ConflictException);
    expect(candidate.create).not.toHaveBeenCalled();
  });

  it('are accepted on an open job', async () => {
    const { service, candidate } = setup({ isActive: true });
    await service.addCandidate(dto, user);
    expect(candidate.create).toHaveBeenCalledTimes(1);
  });

  it('are stored with a lowercase email and refused when that job already has that person, under a lock', async () => {
    const fresh = setup({ isActive: true });
    await fresh.service.addCandidate({ ...dto, name: ' Ann ', email: 'A.B@X.com' }, user);
    expect(fresh.tx.$executeRaw).toHaveBeenCalled();
    expect(fresh.candidate.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { jobId: dto.jobId, email: { equals: 'a.b@x.com', mode: 'insensitive' } },
    }));
    expect(updated(fresh.candidate.create)).toMatchObject({ name: 'Ann', email: 'a.b@x.com' });

    const twin = setup({ isActive: true }, 1, { job: { title: 'Engineer' } });
    await expect(twin.service.addCandidate(dto, user)).rejects.toThrow('a@b.co is already a candidate for Engineer');
    expect(twin.candidate.create).not.toHaveBeenCalled();
  });

  it('need a name that is not blank, and lowercase the email', async () => {
    const failed = (await validate(plainToInstance(AddCandidateDto, { jobId: 'j1', name: '   ', email: 'a@b.co' }))).map((e) => e.property);
    expect(failed).toEqual(['name']);
    expect(plainToInstance(AddCandidateDto, { jobId: 'j1', name: 'A', email: ' A.B@X.com ' }).email).toBe('a.b@x.com');
  });

  it('that are unknown or in another company give a 404 on a stage change', async () => {
    const { service, candidate } = setup(null, 0);
    await expect(service.updateStage('foreign', 'OFFER', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(candidate.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'foreign', job: { orgId: 'o1' } } }));
  });
});

describe('the candidate list', () => {
  const counts = { APPLIED: 40, SCREENING: 0, INTERVIEW: 0, OFFER: 0, HIRED: 0, REJECTED: 3 };

  it('counts every stage of the search, not only the chosen one', async () => {
    const { service, candidate } = setup(null);
    const result = await service.getCandidates(user, { jobId: 'j1', stage: 'APPLIED', search: ' ann ', page: 2 });
    expect(result).toEqual({ items: [], total: 40, page: 2, pageSize: 25, stageCounts: counts });

    const text = { contains: 'ann', mode: 'insensitive' };
    const scope = { job: { orgId: 'o1' }, jobId: 'j1', OR: [{ name: text }, { email: text }] };
    expect(candidate.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: scope }));
    expect(candidate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { ...scope, stage: 'APPLIED' }, skip: 25, take: 25, orderBy: [{ appliedAt: 'desc' }, { id: 'desc' }],
    }));
  });

  it('totals all stages without a stage filter', async () => {
    const { service } = setup(null);
    expect((await service.getCandidates(user, {})).total).toBe(43);
  });

  it('fills each board column by itself and leaves rejected people to the counts', async () => {
    const { service, candidate } = setup(null);
    const board = await service.getBoard(user);
    expect(board.stageCounts).toEqual(counts);
    expect(board.columns.map((c) => c.stage)).toEqual(['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED']);
    expect(candidate.findMany).toHaveBeenCalledTimes(5);
    expect(candidate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { job: { orgId: 'o1' }, stage: 'OFFER' }, take: board.pageSize }));
  });

  it('refuses an unknown stage but takes an empty one from the filter form', async () => {
    const check = (query: object) => validate(plainToInstance(ListCandidatesDto, query));
    expect(await check({ stage: '', page: '2' })).toEqual([]);
    expect((await check({ stage: 'FIRED' })).map((e) => e.property)).toEqual(['stage']);
  });
});
