import { NotFoundException } from '@nestjs/common';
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
