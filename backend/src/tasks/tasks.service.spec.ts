import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

const as = (role: JwtPayload['role'], employeeId: string | null = 'me') => ({ sub: 'u1', orgId: 'o1', employeeId, role }) as JwtPayload;
const doneAt = new Date('2026-11-20T10:00:00Z');

function setup(found: Record<string, unknown> | null, more: { person?: unknown; project?: unknown; locked?: number } = {}) {
  const task = {
    findFirst: jest.fn().mockResolvedValue(found),
    update: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({ id: 'new' }),
  };
  const employee = { findFirst: jest.fn().mockResolvedValue(more.person ?? null) };
  const project = { findFirst: jest.fn().mockResolvedValue(more.project ?? null) };
  const timesheetEntry = { count: jest.fn().mockResolvedValue(more.locked ?? 0) };
  const prisma = { task, employee, project, timesheetEntry } as unknown as PrismaService;
  return { service: new TasksService(prisma), task, employee, timesheetEntry };
}

const hrTask = { id: 't1', title: 'HR private', status: 'TODO', updatedAt: doneAt, createdById: 'hr', assigneeId: null, projectId: null };

describe('TasksService writes', () => {
  it('looks a task up through the caller’s list scope, so a manager gets 404 for one they cannot see', async () => {
    const { service, task } = setup(null);
    await expect(service.deleteTask('t1', as('MANAGER'))).rejects.toThrow(NotFoundException);
    await expect(service.updateTaskStatus('t1', 'DONE', as('MANAGER'))).rejects.toThrow(NotFoundException);
    expect((task.findFirst.mock.calls[0] as [{ where: unknown }])[0].where).toEqual({
      AND: [{ orgId: 'o1', OR: [{ assigneeId: 'me' }, { createdById: 'me' }, { assignee: { managerId: 'me' } }] }, { id: 't1' }],
    });
    expect(task.delete).not.toHaveBeenCalled();
    expect(task.update).not.toHaveBeenCalled();
  });

  it('refuses to delete a task with hours on a submitted or approved week', async () => {
    const { service, task, timesheetEntry } = setup({ ...hrTask, createdById: 'me' }, { locked: 2 });
    await expect(service.deleteTask('t1', as('EMPLOYEE'))).rejects.toThrow(ConflictException);
    expect(timesheetEntry.count).toHaveBeenCalledWith({
      where: { taskId: 't1', timesheet: { orgId: 'o1', status: { in: ['SUBMITTED', 'APPROVED'] } } },
    });
    expect(task.delete).not.toHaveBeenCalled();
  });

  it('does not touch a DONE task saved as DONE again, and keeps its completion time on other edits', async () => {
    const { service, task } = setup({ ...hrTask, status: 'DONE', createdById: 'me' });
    await service.updateTaskStatus('t1', 'DONE', as('EMPLOYEE'));
    expect(task.update).not.toHaveBeenCalled();
    await service.updateTask('t1', { priority: 'LOW' }, as('EMPLOYEE'));
    expect(task.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { priority: 'LOW', updatedAt: doneAt } });
  });

  it('stops an employee moving a task to someone else or another project', async () => {
    const { service, task } = setup({ ...hrTask, createdById: 'me' });
    await expect(service.updateTask('t1', { assigneeId: 'x' }, as('EMPLOYEE'))).rejects.toThrow(ForbiddenException);
    await expect(service.updateTask('t1', { projectId: 'p1' }, as('EMPLOYEE'))).rejects.toThrow(ForbiddenException);
    expect(task.update).not.toHaveBeenCalled();
  });

  it('lets a manager reassign to a direct report but not to someone inactive or outside the team', async () => {
    const report = { id: 'r1', isActive: true, managerId: 'me' };
    const ok = setup({ ...hrTask, createdById: 'me' }, { person: report });
    await ok.service.updateTask('t1', { assigneeId: 'r1' }, as('MANAGER'));
    expect((ok.task.update.mock.calls[0] as [{ data: unknown }])[0].data).toMatchObject({ assigneeId: 'r1' });

    const gone = setup({ ...hrTask, createdById: 'me' }, { person: { ...report, isActive: false } });
    await expect(gone.service.updateTask('t1', { assigneeId: 'r1' }, as('MANAGER'))).rejects.toThrow(BadRequestException);
    const other = setup({ ...hrTask, createdById: 'me' }, { person: { ...report, managerId: 'x' } });
    await expect(other.service.updateTask('t1', { assigneeId: 'r1' }, as('MANAGER'))).rejects.toThrow(ForbiddenException);
  });

  it('refuses to create a task for an inactive person or one from another company', async () => {
    const inactive = setup(null, { person: { id: 'n1', isActive: false, managerId: null } });
    await expect(inactive.service.createTask({ title: 't', assigneeId: 'n1' }, as('HR_ADMIN'))).rejects.toThrow(BadRequestException);
    expect(inactive.employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'n1', orgId: 'o1' } }));
    const foreign = setup(null);
    await expect(foreign.service.createTask({ title: 't', assigneeId: 'x' }, as('HR_ADMIN'))).rejects.toThrow(NotFoundException);
    expect(foreign.task.create).not.toHaveBeenCalled();
  });

  it('refuses a closed project', async () => {
    const { service, task } = setup(null, { project: { status: 'COMPLETED' } });
    await expect(service.createTask({ title: 't', projectId: 'p1' }, as('HR_ADMIN'))).rejects.toThrow(BadRequestException);
    expect(task.create).not.toHaveBeenCalled();
  });
});
