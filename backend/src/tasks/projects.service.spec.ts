import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from './projects.service';

const hr = { sub: 'u1', orgId: 'o1', employeeId: 'me', role: 'HR_ADMIN' } as JwtPayload;
const stored = { id: 'p1', name: 'Apollo', status: 'ACTIVE', startDate: new Date('2026-03-01'), dueDate: new Date('2026-06-30') };

function setup(found: unknown = stored, deleted = 1) {
  const project = {
    findFirst: jest.fn().mockResolvedValue(found),
    create: jest.fn().mockResolvedValue({ id: 'p2' }),
    update: jest.fn().mockResolvedValue({ id: 'p1' }),
    deleteMany: jest.fn().mockResolvedValue({ count: deleted }),
  };
  const audit = { log: jest.fn() };
  return { service: new ProjectsService({ project } as unknown as PrismaService, audit as unknown as AuditService), project, audit };
}

describe('ProjectsService', () => {
  it('refuses a due date before the start date on create', async () => {
    const { service, project } = setup();
    await expect(service.createProject({ name: 'x', startDate: '2026-12-31', dueDate: '2026-01-01' }, hr)).rejects.toThrow(BadRequestException);
    expect(project.create).not.toHaveBeenCalled();
  });

  it('checks the dates as they will be after an update that moves only one of them', async () => {
    const { service, project } = setup();
    await expect(service.updateProject('p1', { dueDate: '2026-02-01' }, hr)).rejects.toThrow(BadRequestException);
    expect(project.update).not.toHaveBeenCalled();
    await service.updateProject('p1', { status: 'COMPLETED' }, hr);
    expect(project.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { status: 'COMPLETED' } });
  });

  it('finds projects only in the caller’s company', async () => {
    const { service } = setup(null);
    await expect(service.updateProject('p9', { name: 'x' }, hr)).rejects.toThrow(NotFoundException);
    await expect(service.deleteProject('p9', hr)).rejects.toThrow(NotFoundException);
  });

  it('deletes only an empty project, in one guarded statement', async () => {
    const empty = setup();
    await empty.service.deleteProject('p1', hr);
    expect(empty.project.deleteMany).toHaveBeenCalledWith({ where: { id: 'p1', orgId: 'o1', tasks: { none: {} }, timesheetEntries: { none: {} } } });
    expect(empty.audit.log).toHaveBeenCalledWith(hr, expect.objectContaining({ action: 'project.deleted' }));

    const busy = setup(stored, 0);
    await expect(busy.service.deleteProject('p1', hr)).rejects.toThrow(ConflictException);
    expect(busy.audit.log).not.toHaveBeenCalled();
  });
});
