import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CandidateStage, type JobPosting, type Prisma } from '@prisma/client';
import { paging } from '../common/utils/paging';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { AddCandidateDto } from './dto/add-candidate.dto';
import type { CreateJobDto } from './dto/create-job.dto';
import type { ListCandidatesDto } from './dto/list-candidates.dto';
import type { UpdateJobDto } from './dto/update-job.dto';

const serializeJob = (j: JobPosting & { _count: { candidates: number } }) => ({
  id: j.id, title: j.title, department: j.department,
  location: j.location, type: j.type, isActive: j.isActive,
  description: j.description, requirements: j.requirements,
  postedAt: j.postedAt.toISOString(),
  closedAt: j.closedAt?.toISOString() ?? null,
  candidateCount: j._count.candidates,
});

const WITH_JOB = { job: { select: { title: true, department: true } } } as const;
const NEWEST_FIRST: Prisma.CandidateOrderByWithRelationInput[] = [{ appliedAt: 'desc' }, { id: 'desc' }];

const serializeCandidate = (c: Prisma.CandidateGetPayload<{ include: typeof WITH_JOB }>) => ({
  id: c.id, name: c.name, email: c.email,
  stage: c.stage, source: c.source,
  appliedAt: c.appliedAt.toISOString(),
  jobTitle: c.job.title,
  jobDepartment: c.job.department,
});

/** Rejected candidates have no column on the board, only a count. */
export const BOARD_STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'] as const satisfies readonly CandidateStage[];
const BOARD_COLUMN_SIZE = 10;

const WITH_COUNT = { _count: { select: { candidates: true } } } as const;

@Injectable()
export class RecruitmentService {
  constructor(private prisma: PrismaService) {}

  async getJobPostings(user: JwtPayload) {
    const rows = await this.prisma.jobPosting.findMany({
      where: { orgId: user.orgId },
      include: WITH_COUNT,
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(serializeJob);
  }

  async createJob(dto: CreateJobDto, user: JwtPayload) {
    const job = await this.prisma.jobPosting.create({
      data: {
        orgId: user.orgId,
        title: dto.title,
        department: dto.department,
        location: dto.location,
        type: dto.type,
        description: dto.description || null,
        requirements: dto.requirements || null,
      },
      include: WITH_COUNT,
    });
    return serializeJob(job);
  }

  async updateJob(id: string, dto: UpdateJobDto, user: JwtPayload) {
    const existing = await this.prisma.jobPosting.findFirst({
      where: { id, orgId: user.orgId },
      select: { id: true, isActive: true },
    });
    if (!existing) throw new NotFoundException('Job posting not found');

    const { isActive, description, requirements, ...fields } = dto;
    const statusChanges = isActive !== undefined && isActive !== existing.isActive;
    const job = await this.prisma.jobPosting.update({
      where: { id: existing.id },
      data: {
        ...fields,
        ...(description !== undefined && { description: description || null }),
        ...(requirements !== undefined && { requirements: requirements || null }),
        ...(statusChanges && { isActive, closedAt: isActive ? null : new Date() }),
      },
      include: WITH_COUNT,
    });
    return serializeJob(job);
  }

  /** One page of candidates. The stage counts ignore the stage filter, so every stage shows its true number. */
  async getCandidates(user: JwtPayload, query: ListCandidatesDto) {
    const { page, pageSize, window } = paging(query);
    const text = query.search?.trim();
    const scope: Prisma.CandidateWhereInput = {
      job: { orgId: user.orgId },
      ...(query.jobId && { jobId: query.jobId }),
      ...(text && { OR: [{ name: { contains: text, mode: 'insensitive' } }, { email: { contains: text, mode: 'insensitive' } }] }),
    };
    const where: Prisma.CandidateWhereInput = { ...scope, ...(query.stage && { stage: query.stage }) };
    const [rows, stageCounts] = await Promise.all([
      this.prisma.candidate.findMany({ where, include: WITH_JOB, orderBy: NEWEST_FIRST, ...window }),
      this.countByStage(scope),
    ]);
    const total = query.stage ? stageCounts[query.stage] : Object.values(stageCounts).reduce((sum, n) => sum + n, 0);
    return { items: rows.map(serializeCandidate), total, page, pageSize, stageCounts };
  }

  /** The first cards of every column. The rest of a column comes from getCandidates with the same page size. */
  async getBoard(user: JwtPayload) {
    const scope: Prisma.CandidateWhereInput = { job: { orgId: user.orgId } };
    const [stageCounts, ...columns] = await Promise.all([
      this.countByStage(scope),
      ...BOARD_STAGES.map((stage) => this.prisma.candidate.findMany({
        where: { ...scope, stage }, include: WITH_JOB, orderBy: NEWEST_FIRST, take: BOARD_COLUMN_SIZE,
      })),
    ]);
    return {
      stageCounts,
      pageSize: BOARD_COLUMN_SIZE,
      columns: BOARD_STAGES.map((stage, i) => ({ stage, items: columns[i].map(serializeCandidate) })),
    };
  }

  private async countByStage(where: Prisma.CandidateWhereInput) {
    const groups = await this.prisma.candidate.groupBy({ by: ['stage'], where, _count: { _all: true } });
    const counts = Object.fromEntries(Object.values(CandidateStage).map((stage) => [stage, 0])) as Record<CandidateStage, number>;
    for (const group of groups) counts[group.stage] = group._count._all;
    return counts;
  }

  async addCandidate(dto: AddCandidateDto, user: JwtPayload) {
    const job = await this.prisma.jobPosting.findFirst({
      where: { id: dto.jobId, orgId: user.orgId },
      select: { isActive: true },
    });
    if (!job) throw new NotFoundException('Job posting not found');
    if (!job.isActive) throw new ConflictException('This job is closed. Reopen it to add candidates.');

    const email = dto.email.trim().toLowerCase();
    return this.prisma.$transaction(async (tx) => {
      // One lock per job and email, so a double click or two recruiters at once can't add the same person to a job twice.
      // The same person may apply to other jobs.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`candidate:${dto.jobId}:${email}`}))`;
      const existing = await tx.candidate.findFirst({
        // Older rows may not be lowercase yet.
        where: { jobId: dto.jobId, email: { equals: email, mode: 'insensitive' } },
        select: { job: { select: { title: true } } },
      });
      if (existing) throw new ConflictException(`${email} is already a candidate for ${existing.job.title}`);
      return tx.candidate.create({
        data: { jobId: dto.jobId, name: dto.name.trim(), email, phone: dto.phone || null, source: dto.source || null },
      });
    });
  }

  async updateStage(candidateId: string, stage: CandidateStage, user: JwtPayload) {
    const { count } = await this.prisma.candidate.updateMany({
      where: { id: candidateId, job: { orgId: user.orgId } },
      data: { stage },
    });
    if (count === 0) throw new NotFoundException('Candidate not found');
    return { success: true };
  }
}
