import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateTaskDto } from './dto/create-task.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';
import type { TaskStatus } from '@prisma/client';
import { zonedInstant } from '../attendance/attendance-time';
import { addDays, todayIn } from '../leave/leave-dates';
import { orgTimeZone } from '../meetings/org-time-zone';
import { dueBefore, PENDING_TASK, rankWorkload, taskListScope, taskSummaryScope, WORKLOAD_SHOWN } from './task-summary.logic';
import { manageableEmployees } from '../attendance/attendance-scope';
import { assignableEmployees, assigneeProblem, LOCKED_TIMESHEET_STATUSES, mayReassignTasks, OPEN_PROJECT_STATUSES, taskWriteProblem, taskWriteScope } from './task-access.logic';

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeTask(t: {
    id: string; title: string; description: string | null;
    status: string; priority: string; dueDate: Date | null;
    assigneeId: string | null; projectId: string | null;
    project: { name: string } | null;
    assignee: { firstName: string; lastName: string; avatarUrl: string | null } | null;
  }) {
    return {
      id: t.id, title: t.title, description: t.description,
      status: t.status, priority: t.priority,
      dueDate: t.dueDate?.toISOString() ?? null,
      project: t.project, assignee: t.assignee,
      assigneeId: t.assigneeId, projectId: t.projectId,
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

  /** Active people the caller may pick as an assignee in the task forms. */
  async getAssignees(user: JwtPayload) {
    const where = assignableEmployees(user);
    if (!where) return [];
    const rows = await this.prisma.employee.findMany({
      where,
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
    });
    return rows.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}` }));
  }

  private async checkAssignee(user: JwtPayload, assigneeId: string) {
    const person = await this.prisma.employee.findFirst({
      where: { id: assigneeId, orgId: user.orgId },
      select: { id: true, isActive: true, managerId: true },
    });
    if (!person) throw new NotFoundException('Assignee not found');
    const problem = assigneeProblem(user, person);
    if (problem) throw (person.isActive ? new ForbiddenException(problem) : new BadRequestException(problem));
  }

  private async checkProject(user: JwtPayload, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, orgId: user.orgId }, select: { status: true } });
    if (!project) throw new NotFoundException('Project not found');
    if (!OPEN_PROJECT_STATUSES.includes(project.status)) throw new BadRequestException('This project is closed, so it cannot take tasks');
  }

  async createTask(dto: CreateTaskDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    await Promise.all([
      dto.assigneeId ? this.checkAssignee(user, dto.assigneeId) : null,
      dto.projectId ? this.checkProject(user, dto.projectId) : null,
    ]);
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

  // Never wider than the list: a task the caller can't see answers 404, like one from another company.
  private async findWritableTask(taskId: string, user: JwtPayload, action: 'edit' | 'delete') {
    const where = taskWriteScope(user, taskId);
    const task = where && await this.prisma.task.findFirst({
      where,
      select: { id: true, title: true, status: true, updatedAt: true, createdById: true, assigneeId: true, projectId: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    const problem = taskWriteProblem(user, task, action);
    if (problem) throw new ForbiddenException(problem);
    return task;
  }

  async updateTaskStatus(taskId: string, status: TaskStatus, user: JwtPayload) {
    const task = await this.findWritableTask(taskId, user, 'edit');
    // No write when nothing changes, so updatedAt of a DONE task stays the moment it was finished.
    if (task.status === status) return { success: true };
    await this.prisma.task.update({
      where: { id: taskId },
      data: { status, updatedAt: new Date() },
    });
    return { success: true };
  }

  async updateTask(taskId: string, dto: UpdateTaskDto, user: JwtPayload) {
    const task = await this.findWritableTask(taskId, user, 'edit');
    const reassigning = (dto.assigneeId !== undefined && dto.assigneeId !== task.assigneeId)
      || (dto.projectId !== undefined && dto.projectId !== task.projectId);
    if (reassigning && !mayReassignTasks(user)) throw new ForbiddenException('Only a manager or HR can change who a task is for or its project');
    await Promise.all([
      dto.assigneeId && dto.assigneeId !== task.assigneeId ? this.checkAssignee(user, dto.assigneeId) : null,
      dto.projectId && dto.projectId !== task.projectId ? this.checkProject(user, dto.projectId) : null,
    ]);
    await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.dueDate !== undefined && {
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        }),
        ...(dto.assigneeId !== undefined && { assigneeId: dto.assigneeId }),
        ...(dto.projectId !== undefined && { projectId: dto.projectId }),
        // There is no completedAt column: a DONE task keeps updatedAt as its completion time, so "completed today" stays true.
        updatedAt: task.status === 'DONE' ? task.updatedAt : new Date(),
      },
    });
    return { success: true };
  }

  async deleteTask(taskId: string, user: JwtPayload) {
    const task = await this.findWritableTask(taskId, user, 'delete');
    const locked = await this.prisma.timesheetEntry.count({
      where: { taskId, timesheet: { orgId: user.orgId, status: { in: LOCKED_TIMESHEET_STATUSES } } },
    });
    if (locked > 0) {
      throw new ConflictException(`"${task.title}" has hours on a submitted or approved timesheet, so it can't be deleted. Mark it done instead.`);
    }
    await this.prisma.task.delete({ where: { id: taskId } });
    return { success: true };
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
