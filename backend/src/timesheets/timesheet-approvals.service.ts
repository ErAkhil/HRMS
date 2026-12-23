import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TimesheetStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { manageableEmployees } from '../attendance/attendance-scope';
import { isDayKey, toDate, toKey } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { TimesheetWeekService } from './timesheet-week.service';
import { REPORT_MAX_DAYS, formatMinutes, spanDays, splitBillable, type MinuteSum } from './timesheets.logic';
import type { ApprovalsQueryDto, ReportQueryDto } from './dto/approvals.dto';

const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();

/** Adds grouped sums into per-key totals. */
function totalsBy<K>(groups: readonly (MinuteSum & { key: K })[]) {
  const out = new Map<K, { minutes: number; billableMinutes: number }>();
  for (const g of groups) {
    const prev = out.get(g.key) ?? { minutes: 0, billableMinutes: 0 };
    const add = splitBillable([g]);
    out.set(g.key, { minutes: prev.minutes + add.minutes, billableMinutes: prev.billableMinutes + add.billableMinutes });
  }
  return out;
}

@Injectable()
export class TimesheetApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly weeks: TimesheetWeekService,
    private readonly audit: AuditService,
  ) {}

  private scopeOf(user: JwtPayload): Prisma.EmployeeWhereInput {
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException('Only managers and HR can review timesheets');
    return scope;
  }

  async list(user: JwtPayload, query: ApprovalsQueryDto) {
    const scope = this.scopeOf(user);
    const { window, ...position } = paging(query);
    const status = query.status ?? 'SUBMITTED';
    const where: Prisma.TimesheetWhereInput = {
      orgId: user.orgId,
      employee: scope,
      ...(status === 'All' ? {} : { status }),
      ...(user.employeeId ? { employeeId: { not: user.employeeId } } : {}),
    };
    const [sheets, total] = await Promise.all([
      this.prisma.timesheet.findMany({
        where,
        include: { employee: { select: { firstName: true, lastName: true } } },
        orderBy: [{ weekStart: 'desc' }, { id: 'desc' }],
        ...window,
      }),
      this.prisma.timesheet.count({ where }),
    ]);
    const sums = sheets.length
      ? await this.prisma.timesheetEntry.groupBy({
          by: ['timesheetId', 'billable'],
          where: { timesheetId: { in: sheets.map((s) => s.id) } },
          _sum: { minutes: true },
        })
      : [];
    const totals = totalsBy(sums.map((g) => ({ ...g, key: g.timesheetId })));
    return {
      items: sheets.map((s) => ({
        id: s.id,
        employeeId: s.employeeId,
        employeeName: fullName(s.employee),
        weekStart: toKey(s.weekStart),
        status: s.status,
        submittedAt: s.submittedAt,
        decisionNote: s.decisionNote,
        ...(totals.get(s.id) ?? { minutes: 0, billableMinutes: 0 }),
      })),
      total,
      ...position,
    };
  }

  /** A week read-only, for its owner or someone who manages them. */
  async view(user: JwtPayload, id: string) {
    const scope = manageableEmployees(user);
    const either: Prisma.TimesheetWhereInput[] = [
      ...(user.employeeId ? [{ employeeId: user.employeeId }] : []),
      ...(scope ? [{ employee: scope }] : []),
    ];
    const sheet = either.length
      ? await this.prisma.timesheet.findFirst({ where: { id, orgId: user.orgId, OR: either }, select: { employeeId: true, weekStart: true } })
      : null;
    if (!sheet) throw new NotFoundException('Timesheet not found');
    return this.weeks.view(sheet.employeeId, toKey(sheet.weekStart), await this.weeks.today(user.orgId));
  }

  async approve(user: JwtPayload, id: string, note: string | undefined, ip: string) {
    return await this.decide(user, id, 'APPROVED', note?.trim() || null, ip);
  }

  async reject(user: JwtPayload, id: string, note: string | undefined, ip: string) {
    const reason = note?.trim();
    if (!reason) throw new BadRequestException('Say why the timesheet is being sent back');
    return await this.decide(user, id, 'REJECTED', reason, ip);
  }

  private async decide(user: JwtPayload, id: string, status: Extract<TimesheetStatus, 'APPROVED' | 'REJECTED'>, note: string | null, ip: string) {
    const scope = this.scopeOf(user);
    const sheet = await this.prisma.timesheet.findFirst({
      where: { id, orgId: user.orgId, employee: scope },
      select: { employeeId: true, weekStart: true, employee: { select: { firstName: true, lastName: true } } },
    });
    if (!sheet) throw new NotFoundException('Timesheet not found, or not from your team');
    if (sheet.employeeId === user.employeeId) throw new ForbiddenException('You cannot approve your own timesheet');

    const { count } = await this.prisma.timesheet.updateMany({
      where: { id, status: 'SUBMITTED' },
      data: { status, decidedBy: user.sub, decidedAt: new Date(), decisionNote: note },
    });
    if (count === 0) {
      const now = await this.prisma.timesheet.findUnique({ where: { id }, select: { status: true } });
      throw new ConflictException(`This timesheet is ${now?.status.toLowerCase() ?? 'gone'}, not waiting for review`);
    }

    const { _sum } = await this.prisma.timesheetEntry.aggregate({ where: { timesheetId: id }, _sum: { minutes: true } });
    const verb = status === 'APPROVED' ? 'approved' : 'rejected';
    await this.audit.log(user, {
      action: `timesheet.${verb}`,
      resource: `Timesheet ${id}`,
      details: `${status === 'APPROVED' ? 'Approved' : 'Rejected'} ${fullName(sheet.employee)}'s week of ${toKey(sheet.weekStart)} (${formatMinutes(_sum.minutes ?? 0)} h)`,
      ipAddress: ip,
    });
    return { id, status };
  }

  async report(user: JwtPayload, query: ReportQueryDto) {
    const scope = this.scopeOf(user);
    const { from, to } = query;
    if (!isDayKey(from) || !isDayKey(to)) throw new BadRequestException('Use real dates for the range');
    if (from > to) throw new BadRequestException('The start date must be on or before the end date');
    if (spanDays(from, to) > REPORT_MAX_DAYS) throw new BadRequestException(`Pick a range of at most ${REPORT_MAX_DAYS} days`);

    if (query.employeeId) {
      const inScope = await this.prisma.employee.findFirst({ where: { AND: [scope, { id: query.employeeId }] }, select: { id: true } });
      if (!inScope) throw new NotFoundException('Employee not found, or not from your team');
    }
    const noProject = query.projectId === 'none';
    if (query.projectId && !noProject) {
      const project = await this.prisma.project.findFirst({ where: { id: query.projectId, orgId: user.orgId }, select: { id: true } });
      if (!project) throw new NotFoundException('Project not found');
    }

    const statuses: TimesheetStatus[] = query.includeSubmitted ? ['APPROVED', 'SUBMITTED'] : ['APPROVED'];
    const where: Prisma.TimesheetEntryWhereInput = {
      date: { gte: toDate(from), lte: toDate(to) },
      ...(query.projectId ? { projectId: noProject ? null : query.projectId } : {}),
      timesheet: { orgId: user.orgId, status: { in: statuses }, employee: scope, ...(query.employeeId ? { employeeId: query.employeeId } : {}) },
    };
    const [byProjectRows, bySheetRows] = await Promise.all([
      this.prisma.timesheetEntry.groupBy({ by: ['projectId', 'billable'], where, _sum: { minutes: true } }),
      this.prisma.timesheetEntry.groupBy({ by: ['timesheetId', 'billable'], where, _sum: { minutes: true } }),
    ]);

    const projectIds = [...new Set(byProjectRows.map((r) => r.projectId).filter((id): id is string => !!id))];
    const sheetIds = [...new Set(bySheetRows.map((r) => r.timesheetId))];
    const [projects, sheets] = await Promise.all([
      this.prisma.project.findMany({ where: { id: { in: projectIds }, orgId: user.orgId }, select: { id: true, name: true } }),
      this.prisma.timesheet.findMany({ where: { id: { in: sheetIds }, orgId: user.orgId }, select: { id: true, employeeId: true, employee: { select: { firstName: true, lastName: true } } } }),
    ]);
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    const sheetOwner = new Map(sheets.map((s) => [s.id, s]));
    const byMinutes = (a: { minutes: number }, b: { minutes: number }) => b.minutes - a.minutes;

    const byProject = [...totalsBy(byProjectRows.map((r) => ({ ...r, key: r.projectId })))]
      .map(([projectId, t]) => ({ projectId, name: projectId ? projectName.get(projectId) ?? 'Unknown project' : 'No project', ...t }))
      .sort(byMinutes);
    const personRows = bySheetRows.flatMap((r) => {
      const owner = sheetOwner.get(r.timesheetId);
      return owner ? [{ ...r, key: owner.employeeId }] : [];
    });
    const names = new Map(sheets.map((s) => [s.employeeId, fullName(s.employee)]));
    const byPerson = [...totalsBy(personRows)].map(([employeeId, t]) => ({ employeeId, name: names.get(employeeId) ?? '', ...t })).sort(byMinutes);

    return { from, to, statuses, total: splitBillable(byProjectRows), byProject, byPerson };
  }
}
