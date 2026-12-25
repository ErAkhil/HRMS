import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateCourseDto, UpdateCourseDto } from './dto/course.dto';

/** The company's course catalog, managed by HR. */
@Injectable()
export class CoursesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async create(dto: CreateCourseDto, user: JwtPayload) {
    const course = await this.prisma.course.create({
      data: {
        orgId: user.orgId,
        title: dto.title,
        description: dto.description || null,
        category: dto.category,
        duration: dto.duration,
        level: dto.level ?? 'Beginner',
      },
    });
    await this.audit.log(user, { action: 'course.created', resource: `Course ${course.id}`, details: `Added course ${course.title}` });
    return course;
  }

  async update(id: string, dto: UpdateCourseDto, user: JwtPayload) {
    const { count } = await this.prisma.course.updateMany({
      where: { id, orgId: user.orgId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description || null }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.duration !== undefined && { duration: dto.duration }),
        ...(dto.level !== undefined && { level: dto.level }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
    if (count === 0) throw new NotFoundException('Course not found');
    if (dto.isActive !== undefined) {
      await this.audit.log(user, {
        action: dto.isActive ? 'course.reopened' : 'course.retired',
        resource: `Course ${id}`,
        details: dto.isActive ? 'Course back in the catalog' : 'Course taken out of the catalog',
      });
    }
    return this.prisma.course.findFirstOrThrow({ where: { id, orgId: user.orgId } });
  }
}
