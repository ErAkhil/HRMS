import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toKey, todayIn } from '../leave/leave-dates';
import { historyRows } from './salary-history.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

const HR_ROLES: readonly string[] = ['HR_ADMIN', 'SUPER_ADMIN'];

/** Who earned what from when. Pay is private: only the company's HR admins and super admins, and the person. */
@Injectable()
export class SalaryHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async history(id: string, user: JwtPayload) {
    const employee = await this.prisma.employee.findFirst({
      where: { id, orgId: user.orgId },
      select: { id: true, salary: true, org: { select: { timezone: true } } },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    if (employee.id !== user.employeeId && !HR_ROLES.includes(user.role)) {
      throw new ForbiddenException('Only HR can see salary history');
    }

    const rows = await this.prisma.salaryRevision.findMany({
      where: { employeeId: id, orgId: user.orgId },
      select: { id: true, annualSalary: true, effectiveFrom: true, changedById: true, createdAt: true },
    });
    const changers = [...new Set(rows.map((r) => r.changedById).filter((u): u is string => !!u))];
    const names = new Map(
      (changers.length
        ? await this.prisma.employee.findMany({ where: { orgId: user.orgId, userId: { in: changers } }, select: { userId: true, firstName: true, lastName: true } })
        : []
      ).map((e) => [e.userId, `${e.firstName} ${e.lastName}`]),
    );
    const items = historyRows(
      rows.map((r) => ({
        id: r.id,
        annualSalary: Number(r.annualSalary),
        effectiveFrom: toKey(r.effectiveFrom),
        changedBy: r.changedById ? (names.get(r.changedById) ?? null) : null,
        createdAt: r.createdAt.toISOString(),
      })),
      todayIn(employee.org.timezone),
    );
    return { currentSalary: Number(employee.salary), items };
  }
}
