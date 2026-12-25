import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { progressChange } from './learning.logic';

const isDuplicate = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}

  async getLearningData(user: JwtPayload) {
    if (!user.employeeId) return { enrollments: [], certifications: [], allCourses: [] };

    const [enrollments, certifications, allCourses] = await Promise.all([
      this.prisma.courseEnrollment.findMany({
        where: { employeeId: user.employeeId },
        include: { course: true },
        orderBy: { enrolledAt: 'desc' },
      }),
      this.prisma.employeeCertification.findMany({
        where: { employeeId: user.employeeId },
        orderBy: { earnedAt: 'desc' },
      }),
      this.prisma.course.findMany({
        where: { orgId: user.orgId, isActive: true },
        include: { _count: { select: { enrollments: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return { enrollments, certifications, allCourses };
  }

  async enroll(courseId: string, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, orgId: user.orgId, isActive: true },
      select: { id: true },
    });
    if (!course) throw new NotFoundException('Course not found');

    try {
      await this.prisma.courseEnrollment.upsert({
        where: { courseId_employeeId: { courseId, employeeId: user.employeeId } },
        create: { courseId, employeeId: user.employeeId, progress: 0 },
        update: {},
      });
    } catch (err) {
      // Two enrol clicks at once: the other request created the row, which is all this one wanted.
      if (!isDuplicate(err)) throw err;
    }
    return { success: true };
  }

  async updateProgress(enrollmentId: string, progress: number, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');

    const enrollment = await this.prisma.courseEnrollment.findFirst({
      where: { id: enrollmentId, employeeId: user.employeeId, course: { orgId: user.orgId } },
      select: { id: true, progress: true, completedAt: true, course: { select: { isActive: true } } },
    });

    if (!enrollment) throw new NotFoundException('Enrollment not found');
    const change = progressChange(enrollment, progress);
    if ('error' in change) throw new BadRequestException(change.error);
    if ('unchanged' in change) return { success: true };
    if (!enrollment.course.isActive) throw new BadRequestException('This course is no longer offered');

    // Only while not completed, so a parallel save of 100 can't move the completion date.
    const { count } = await this.prisma.courseEnrollment.updateMany({
      where: { id: enrollmentId, completedAt: null },
      data: change.data,
    });
    if (count === 0 && progress < 100) throw new BadRequestException('This course is already completed, so its progress can no longer go down');
    return { success: true };
  }

  async getOrgStats(user: JwtPayload) {
    const [totalEnrollments, completedEnrollments, certCount] = await Promise.all([
      this.prisma.courseEnrollment.count({ where: { employee: { orgId: user.orgId } } }),
      this.prisma.courseEnrollment.count({ where: { employee: { orgId: user.orgId }, completedAt: { not: null } } }),
      this.prisma.employeeCertification.count({ where: { employee: { orgId: user.orgId } } }),
    ]);

    return {
      totalEnrollments, completedEnrollments, certCount,
      completionRate: totalEnrollments > 0 ? Math.round((completedEnrollments / totalEnrollments) * 100) : 0,
    };
  }
}
