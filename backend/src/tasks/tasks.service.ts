import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateTaskDto } from './dto/create-task.dto';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';
import type { TaskStatus } from '@prisma/client';
import { zonedInstant } from '../attendance/attendance-time';
import { addDays, todayIn } from '../leave/leave-dates';
import { orgTimeZone } from '../meetings/org-time-zone';
import { dueBefore, PENDING_TASK, rankWorkload, taskListScope, taskSummaryScope, WORKLOAD_SHOWN } from './task-summary.logic';
import { manageableEmployees } from '../attendance/attendance-scope';

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeTask(t: {
    id: string; title: string; description: string | null;
    status: string; priority: string; dueDate: Date | null;
    project: { name: string } | null;
    assignee: { firstName: string; lastName: string; avatarUrl: string | null } | null;
  }) {
    return {
      id: t.id, title: t.title, description: t.description,
      status: t.status, priority: t.priority,
      dueDate: t.dueDate?.toISOString() ?? null,
      project: t.project, assignee: t.assignee,
    };
  }

  async getMyTasks(user: JwtPayload) {
    if (!user.employeeId) return [];
    const rows = await this.prisma.task.findMany({
      where: {
        orgId: user.orgId,
        OR: [{ assigneeId: user.employeeId }, { createdById: user.employeeId }],
      },
      include: {
        assignee: { select: { firstName: true, lastName: true, avatarUrl: true } },
        project: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.serializeTask(row));
  }

  async getOrgTasks(user: JwtPayload) {
    const where = taskListScope(user);
    if (!where) return [];
    const rows = await this.prisma.task.findMany({
      where,
      include: {
        assignee: { select: { firstName: true, lastName: true, avatarUrl: true } },
        project: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.serializeTask(row));
  }

  async getProjects(user: JwtPayload) {
    const rows = await this.prisma.project.findMany({
      where: { orgId: user.orgId },
      include: {
        _count: { select: { tasks: true } },
        tasks: { select: { status: true } },
      },
      orderBy: { createdAt: 'desc' },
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

  async getTeamWorkload(user: JwtPayload) {
    const empty = { members: [], teamSize: 0, withTasks: 0 };
    const scope = manageableEmployees(user);
    if (!scope) return empty;
    const team = { ...scope, isActive: true };
    const [teamSize, counts] = await Promise.all([
      this.prisma.employee.count({ where: team }),
      this.prisma.task.groupBy({
        by: ['assigneeId', 'status'],
        where: { orgId: user.orgId, assignee: team },
        _count: { _all: true },
      }),
    ]);
    const ranked = rankWorkload(counts);
    const top = ranked.slice(0, WORKLOAD_SHOWN);
    const people = await this.prisma.employee.findMany({
      where: { orgId: user.orgId, id: { in: top.map((p) => p.id) } },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true },
    });
    const byId = new Map(people.map((p) => [p.id, p]));
    const members = top.flatMap((p) => {
      const e = byId.get(p.id);
      return e ? [{ id: p.id, name: `${e.firstName} ${e.lastName}`, avatarUrl: e.avatarUrl, tasks: p.tasks, done: p.done }] : [];
    });
    return { members, teamSize, withTasks: ranked.length };
  }

  async createTask(dto: CreateTaskDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    const [assignee, project] = await Promise.all([
      dto.assigneeId ? this.prisma.employee.findFirst({ where: { id: dto.assigneeId, orgId: user.orgId }, select: { id: true } }) : true,
      dto.projectId ? this.prisma.project.findFirst({ where: { id: dto.projectId, orgId: user.orgId }, select: { id: true } }) : true,
    ]);
    if (!assignee) throw new NotFoundException('Assignee not found');
    if (!project) throw new NotFoundException('Project not found');
    return this.prisma.task.create({
      data: {
        orgId: user.orgId,
        title: dto.title,
        description: dto.description,
        priority: dto.priority ?? 'MEDIUM',
        ...(dto.status && { status: dto.status }),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        assigneeId: dto.assigneeId,
        projectId: dto.projectId,
        createdById: user.employeeId,
      },
    });
  }

  // Employees may only touch tasks they created or are assigned; deleting is creator-only.
  private async findOwnedTask(taskId: string, user: JwtPayload, action: 'edit' | 'delete') {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, orgId: user.orgId },
      select: { id: true, createdById: true, assigneeId: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    if (user.role === 'EMPLOYEE') {
      const isCreator = !!user.employeeId && task.createdById === user.employeeId;
      const isAssignee = !!user.employeeId && task.assigneeId === user.employeeId;
      if (action === 'delete' ? !isCreator : !(isCreator || isAssignee)) {
        throw new ForbiddenException(`You cannot ${action} this task`);
      }
    }
    return task;
  }

  async updateTaskStatus(taskId: string, status: TaskStatus, user: JwtPayload) {
    await this.findOwnedTask(taskId, user, 'edit');
    await this.prisma.task.update({
      where: { id: taskId },
      data: { status, updatedAt: new Date() },
    });
    return { success: true };
  }

  async updateTask(taskId: string, dto: UpdateTaskDto, user: JwtPayload) {
    await this.findOwnedTask(taskId, user, 'edit');
    await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.dueDate !== undefined && {
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        }),
        updatedAt: new Date(),
      },
    });
    return { success: true };
  }

  async deleteTask(taskId: string, user: JwtPayload) {
    await this.findOwnedTask(taskId, user, 'delete');
    await this.prisma.task.delete({ where: { id: taskId } });
    return { success: true };
  }

  async createProject(dto: CreateProjectDto, user: JwtPayload) {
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

  async getSummary(user: JwtPayload) {
    const where = taskSummaryScope(user);
    if (!where) return { pending: 0, completed: 0, overdue: 0, completedToday: 0, total: 0 };

    const timeZone = await orgTimeZone(this.prisma, user.orgId);
    const today = todayIn(timeZone);
    const dayStart = zonedInstant(today, 0, timeZone);
    const dayEnd = zonedInstant(addDays(today, 1), 0, timeZone);

    const [pending, completed, overdue, completedToday] = await Promise.all([
      this.prisma.task.count({ where: { AND: [where, PENDING_TASK] } }),
      this.prisma.task.count({ where: { ...where, status: 'DONE' } }),
      this.prisma.task.count({ where: { AND: [where, PENDING_TASK, dueBefore(today)] } }),
      this.prisma.task.count({ where: { ...where, status: 'DONE', updatedAt: { gte: dayStart, lt: dayEnd } } }),
    ]);

    return { pending, completed, overdue, completedToday, total: pending + completed };
  }
}
