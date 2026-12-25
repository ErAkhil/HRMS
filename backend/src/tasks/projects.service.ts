import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { UpdateProjectDto } from './dto/update-project.dto';
import { projectDatesProblem } from './task-access.logic';

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async getProjects(user: JwtPayload) {
    const rows = await this.prisma.project.findMany({
      where: { orgId: user.orgId },
      include: {
        _count: { select: { tasks: true } },
        tasks: { select: { status: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((p) => {
      const total = p._count.tasks;
      const done = p.tasks.filter((t) => t.status === 'DONE').length;
      return {
        id: p.id, name: p.name, description: p.description, status: p.status,
        startDate: p.startDate?.toISOString() ?? null,
        dueDate: p.dueDate?.toISOString() ?? null,
        totalTasks: total, doneTasks: done,
        progress: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });
  }

  async createProject(dto: CreateProjectDto, user: JwtPayload) {
    const problem = projectDatesProblem(dto.startDate, dto.dueDate);
    if (problem) throw new BadRequestException(problem);
    return this.prisma.project.create({
      data: {
        orgId: user.orgId,
        name: dto.name,
        description: dto.description,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
    });
  }

  async updateProject(id: string, dto: UpdateProjectDto, user: JwtPayload) {
    const project = await this.prisma.project.findFirst({ where: { id, orgId: user.orgId } });
    if (!project) throw new NotFoundException('Project not found');
    // Check the dates as they will be after the change, so moving only one of them can't cross the other.
    const start = dto.startDate !== undefined ? dto.startDate : day(project.startDate);
    const due = dto.dueDate !== undefined ? dto.dueDate : day(project.dueDate);
    const problem = projectDatesProblem(start, due);
    if (problem) throw new BadRequestException(problem);

    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.startDate !== undefined && { startDate: dto.startDate ? new Date(dto.startDate) : null }),
        ...(dto.dueDate !== undefined && { dueDate: dto.dueDate ? new Date(dto.dueDate) : null }),
      },
    });
    if (dto.status !== undefined && dto.status !== project.status) {
      await this.audit.log(user, {
        action: 'project.status_changed',
        resource: `Project ${id}`,
        details: `${project.name}: ${project.status} to ${dto.status}`,
      });
    }
    return updated;
  }

  /** Only an empty project can be deleted; one with tasks or logged hours is closed instead, so no history changes. */
  async deleteProject(id: string, user: JwtPayload) {
    const project = await this.prisma.project.findFirst({ where: { id, orgId: user.orgId }, select: { id: true, name: true } });
    if (!project) throw new NotFoundException('Project not found');
    // One statement, so a task or hours added after a separate check can't be orphaned.
    const { count } = await this.prisma.project.deleteMany({
      where: { id, orgId: user.orgId, tasks: { none: {} }, timesheetEntries: { none: {} } },
    });
    if (count === 0) {
      throw new ConflictException('This project has tasks or logged hours. Mark it completed or cancelled instead of deleting it.');
    }
    await this.audit.log(user, { action: 'project.deleted', resource: `Project ${id}`, details: `Deleted project ${project.name}` });
    return { success: true };
  }
}
