import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuditService } from '../audit/audit.service';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/course.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { LearningService } from './learning.service';

const user = { sub: 'u1', orgId: 'o1', employeeId: 'e1', role: 'EMPLOYEE' } as JwtPayload;

function setup(course: { id: string } | null) {
  const findFirst = jest.fn().mockResolvedValue(course);
  const upsert = jest.fn().mockResolvedValue({});
  const prisma = { course: { findFirst }, courseEnrollment: { upsert } } as unknown as PrismaService;
  return { service: new LearningService(prisma), findFirst, upsert };
}

describe('LearningService.enroll', () => {
  it('rejects a course outside the user’s organization', async () => {
    const { service, findFirst, upsert } = setup(null);
    await expect(service.enroll('foreign', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'foreign', orgId: 'o1', isActive: true } }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('enrolls in a course of the same organization', async () => {
    const { service, upsert } = setup({ id: 'c1' });
    await expect(service.enroll('c1', user)).resolves.toEqual({ success: true });
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});

describe('LearningService.getLearningData', () => {
  it('returns every active course, not only the newest', async () => {
    const courses = jest.fn().mockResolvedValue([]);
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = { course: { findMany: courses }, courseEnrollment: none, employeeCertification: none } as unknown as PrismaService;
    await new LearningService(prisma).getLearningData(user);
    expect(courses).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1', isActive: true } }));
    expect(courses).toHaveBeenCalledWith(expect.not.objectContaining({ take: expect.anything() as unknown }));
  });
});

describe('LearningService.enroll race', () => {
  it('treats a parallel enrolment that already created the row as success', async () => {
    const { service, upsert } = setup({ id: 'c1' });
    upsert.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.enroll('c1', user)).resolves.toEqual({ success: true });
  });
});

describe('LearningService.updateProgress', () => {
  function progress(found: unknown, count = 1) {
    const findFirst = jest.fn().mockResolvedValue(found);
    const updateMany = jest.fn().mockResolvedValue({ count });
    const prisma = { courseEnrollment: { findFirst, updateMany } } as unknown as PrismaService;
    return { service: new LearningService(prisma), findFirst, updateMany };
  }
  const june = new Date('2026-06-01');

  it('keeps the completion date when 100 is saved again, and refuses going lower', async () => {
    const done = progress({ id: 'n1', progress: 100, completedAt: june, course: { isActive: true } });
    await expect(done.service.updateProgress('n1', 100, user)).resolves.toEqual({ success: true });
    await expect(done.service.updateProgress('n1', 10, user)).rejects.toBeInstanceOf(BadRequestException);
    expect(done.updateMany).not.toHaveBeenCalled();
    expect(done.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'n1', employeeId: 'e1', course: { orgId: 'o1' } } }));
  });

  it('completes once, guarded against a parallel save', async () => {
    const open = progress({ id: 'n1', progress: 40, completedAt: null, course: { isActive: true } });
    await open.service.updateProgress('n1', 100, user);
    expect(open.updateMany).toHaveBeenCalledWith({ where: { id: 'n1', completedAt: null }, data: { progress: 100, completedAt: expect.any(Date) as Date } });
  });

  it('refuses progress on a course that was taken out of the catalog', async () => {
    const retired = progress({ id: 'n1', progress: 40, completedAt: null, course: { isActive: false } });
    await expect(retired.service.updateProgress('n1', 50, user)).rejects.toThrow('This course is no longer offered');
  });
});

describe('CoursesService', () => {
  const hr = { ...user, role: 'HR_ADMIN' } as JwtPayload;
  it('adds a course to the caller’s company and edits only its own', async () => {
    const course = {
      create: jest.fn().mockResolvedValue({ id: 'c1', title: 'Safety' }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      findFirstOrThrow: jest.fn(),
    };
    const audit = { log: jest.fn() };
    const service = new CoursesService({ course } as unknown as PrismaService, audit as unknown as AuditService);
    await service.create({ title: 'Safety', category: 'Compliance', duration: '1 hour' }, hr);
    expect(course.create).toHaveBeenCalledWith({ data: expect.objectContaining({ orgId: 'o1', title: 'Safety', level: 'Beginner' }) as object });
    await expect(service.update('foreign', { isActive: false }, hr)).rejects.toBeInstanceOf(NotFoundException);
    expect(course.updateMany).toHaveBeenCalledWith({ where: { id: 'foreign', orgId: 'o1' }, data: { isActive: false } });
  });
});

describe('CreateCourseDto', () => {
  it('needs a title, category and duration that are not blank', async () => {
    const errors = await validate(plainToInstance(CreateCourseDto, { title: '   ', category: 'x', duration: '1h' }));
    expect(errors.map((e) => e.property)).toEqual(['title']);
  });
});
