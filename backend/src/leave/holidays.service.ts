import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { recountLeave } from './leave-recount';
import { isDayKey, toDate, toKey, type DayKey } from './leave-dates';
import type { CreateHolidayDto, UpdateHolidayDto } from './dto/holiday.dto';

const serialize = (h: { id: string; date: Date; name: string; optional: boolean }) => ({
  id: h.id, date: toKey(h.date), name: h.name, optional: h.optional,
});

@Injectable()
export class HolidaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(orgId: string, year: number) {
    const rows = await this.prisma.holiday.findMany({
      where: { orgId, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
      orderBy: { date: 'asc' },
    });
    return rows.map(serialize);
  }

  async create(dto: CreateHolidayDto, user: JwtPayload, ip: string) {
    if (!isDayKey(dto.date)) throw new BadRequestException('Invalid date');
    try {
      const h = await this.prisma.holiday.create({
        data: { orgId: user.orgId, date: toDate(dto.date), name: dto.name.trim(), optional: dto.optional ?? false },
      });
      await this.afterChange(user, ip, 'leave.holiday_added', `${dto.name} on ${dto.date}${h.optional ? ' (optional)' : ''}`, [dto.date]);
      return serialize(h);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('There is already a holiday on that date');
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateHolidayDto, user: JwtPayload, ip: string) {
    const current = await this.prisma.holiday.findFirst({ where: { id, orgId: user.orgId } });
    if (!current) throw new NotFoundException('Holiday not found');
    if (dto.date && !isDayKey(dto.date)) throw new BadRequestException('Invalid date');
    try {
      const h = await this.prisma.holiday.update({
        where: { id },
        data: { ...(dto.date && { date: toDate(dto.date) }), ...(dto.name && { name: dto.name.trim() }), ...(dto.optional !== undefined && { optional: dto.optional }) },
      });
      await this.afterChange(user, ip, 'leave.holiday_updated', `${h.name} on ${toKey(h.date)}`, [toKey(current.date), toKey(h.date)]);
      return serialize(h);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('There is already a holiday on that date');
      }
      throw err;
    }
  }

  async remove(id: string, user: JwtPayload, ip: string) {
    const current = await this.prisma.holiday.findFirst({ where: { id, orgId: user.orgId } });
    if (!current) throw new NotFoundException('Holiday not found');
    await this.prisma.holiday.delete({ where: { id } });
    await this.afterChange(user, ip, 'leave.holiday_removed', `${current.name} on ${toKey(current.date)}`, [toKey(current.date)]);
    return { success: true };
  }

  private async afterChange(user: JwtPayload, ip: string, action: string, details: string, dates: DayKey[]) {
    await this.audit.log(user, { action, resource: 'Holiday calendar', details, ipAddress: ip });
    // A holiday added or removed changes how many working days existing leave uses.
    await recountLeave(this.prisma, user.orgId, { OR: dates.map((d) => ({ startDate: { lte: toDate(d) }, endDate: { gte: toDate(d) } })) });
  }
}
