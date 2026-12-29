import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, TaxRegime } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { fyRange } from '../payroll/statutory/fy.logic';
import { toDate } from '../leave/leave-dates';
import { TaxContextService } from './tax-context.service';
import { canChangeRegime, regimeChangeRefusal, regimeCutoffDay, regimeOf, toPriorIncome } from './tax.logic';
import type { PriorIncomeDto, TaxPeopleQueryDto } from './dto/tax.dto';

const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();

@Injectable()
export class TaxPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: TaxContextService,
    private readonly audit: AuditService,
  ) {}

  /** Regime, how often it was changed and whether the employee may still change it, for FY `fy`. */
  async regimeState(orgId: string, employeeId: string, fy: number, today: string) {
    const [choice, cutoff] = await Promise.all([
      this.prisma.taxRegimeChoice.findFirst({ where: { orgId, employeeId, fy }, select: { regime: true, changes: true } }),
      this.context.regimeCutoff(orgId),
    ]);
    const changes = choice?.changes ?? 0;
    return {
      regime: regimeOf(choice),
      regimeChanges: changes,
      canChangeRegime: canChangeRegime(today, fy, cutoff, changes),
      cutoff: regimeCutoffDay(fy, cutoff),
    };
  }

  /** The employee's own change: once per FY, only up to the cutoff day of the current FY. */
  async setOwnRegime(user: JwtPayload, regime: TaxRegime) {
    const employeeId = this.context.ownEmployee(user);
    const { today, fy } = await this.context.today(user.orgId);
    const [choice, cutoff] = await Promise.all([
      this.prisma.taxRegimeChoice.findFirst({ where: { orgId: user.orgId, employeeId, fy } }),
      this.context.regimeCutoff(user.orgId),
    ]);
    if (regimeOf(choice) === regime) return { fy, ...(await this.regimeState(user.orgId, employeeId, fy, today)) };
    const refusal = regimeChangeRefusal(today, fy, cutoff, choice?.changes ?? 0);
    if (refusal) throw new BadRequestException(refusal);

    if (choice) {
      // Conditional on the count read above, so two changes at once can't both pass.
      const { count } = await this.prisma.taxRegimeChoice.updateMany({
        where: { id: choice.id, changes: choice.changes },
        data: { regime, changes: { increment: 1 }, setById: null },
      });
      if (count === 0) throw new ConflictException('Your regime was changed in the meantime; reload and try again');
    } else {
      // The (employeeId, fy) unique key turns a second create at the same moment into a conflict.
      await this.prisma.taxRegimeChoice.create({ data: { orgId: user.orgId, employeeId, fy, regime, changes: 1 } });
    }
    return { fy, ...(await this.regimeState(user.orgId, employeeId, fy, today)) };
  }

  /** HR may set anyone's regime for any FY at any time, except their own (that goes through the employee rule). */
  async hrSetRegime(user: JwtPayload, employeeId: string, fy: number, regime: TaxRegime, ip: string) {
    const employee = await this.context.orgEmployee(user, employeeId);
    if (employeeId === user.employeeId) throw new ForbiddenException('Change your own regime from your tax page; another HR admin can override it');
    await this.prisma.taxRegimeChoice.upsert({
      where: { employeeId_fy: { employeeId, fy } },
      create: { orgId: user.orgId, employeeId, fy, regime, setById: user.sub },
      update: { regime, setById: user.sub },
    });
    await this.audit.log(user, {
      action: 'tax.regime.set',
      resource: `Employee ${employeeId}`,
      details: `Set ${fullName(employee)}'s tax regime for FY ${fy} to ${regime}`,
      ipAddress: ip,
    });
    const { today } = await this.context.today(user.orgId);
    return { fy, ...(await this.regimeState(user.orgId, employeeId, fy, today)) };
  }

  /** Pay and tax for months of the FY run elsewhere. HR enters it, but not for themselves. */
  async setPriorIncome(user: JwtPayload, employeeId: string, dto: PriorIncomeDto, ip: string) {
    const employee = await this.context.orgEmployee(user, employeeId);
    if (employeeId === user.employeeId) throw new ForbiddenException('Another HR admin must enter your own earlier income');
    const data = { gross: dto.gross, tds: dto.tds, pf: dto.pf, professionalTax: dto.professionalTax, note: dto.note?.trim() || null, enteredById: user.sub };
    const saved = await this.prisma.priorIncome.upsert({
      where: { employeeId_fy: { employeeId, fy: dto.fy } },
      create: { orgId: user.orgId, employeeId, fy: dto.fy, ...data },
      update: data,
    });
    await this.audit.log(user, {
      action: 'tax.prior-income.set',
      resource: `Employee ${employeeId}`,
      details: `Entered earlier income for ${fullName(employee)}, FY ${dto.fy}: gross ${dto.gross}, TDS ${dto.tds}`,
      ipAddress: ip,
    });
    return { fy: dto.fy, employeeId, priorIncome: toPriorIncome(saved) };
  }

  /** Everyone employed at some point in the FY, with their regime and declaration totals. */
  async list(user: JwtPayload, query: TaxPeopleQueryDto) {
    const fy = query.fy ?? (await this.context.today(user.orgId)).fy;
    const { first, last } = fyRange(fy);
    const { window, ...position } = paging(query);
    const search = query.search?.trim();
    const where: Prisma.EmployeeWhereInput = {
      orgId: user.orgId,
      startDate: { lte: toDate(last) },
      OR: [{ endDate: null }, { endDate: { gte: toDate(first) } }],
      ...(search
        ? { AND: [{ OR: [{ firstName: { contains: search, mode: 'insensitive' } }, { lastName: { contains: search, mode: 'insensitive' } }, { employeeCode: { contains: search, mode: 'insensitive' } }] }] }
        : {}),
    };
    const [people, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        select: { id: true, firstName: true, lastName: true, employeeCode: true, title: true, pan: true, isActive: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
        ...window,
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { fy, items: await this.figures(user.orgId, fy, people), total, ...position };
  }

  /** Regime, declaration totals and earlier income for one page of people. */
  private async figures(orgId: string, fy: number, people: { id: string; firstName: string; lastName: string; employeeCode: string; title: string; pan: string | null; isActive: boolean }[]) {
    const ids = people.map((p) => p.id);
    const [choices, priors, sums] = ids.length
      ? await Promise.all([
          this.prisma.taxRegimeChoice.findMany({ where: { orgId, fy, employeeId: { in: ids } }, select: { employeeId: true, regime: true, changes: true } }),
          this.prisma.priorIncome.findMany({ where: { orgId, fy, employeeId: { in: ids } } }),
          this.prisma.taxDeclaration.groupBy({
            by: ['employeeId', 'status'],
            where: { orgId, fy, employeeId: { in: ids } },
            _sum: { amount: true, approvedAmount: true },
          }),
        ])
      : [[], [], []];
    const choiceOf = new Map(choices.map((c) => [c.employeeId, c]));
    const priorOf = new Map(priors.map((p) => [p.employeeId, p]));
    return people.map((p) => {
      const mine = sums.filter((s) => s.employeeId === p.id);
      const choice = choiceOf.get(p.id);
      return {
        id: p.id,
        name: fullName(p),
        employeeCode: p.employeeCode,
        title: p.title,
        pan: p.pan,
        isActive: p.isActive,
        regime: regimeOf(choice),
        regimeChanges: choice?.changes ?? 0,
        // Declared counts what is still standing: waiting for review or approved.
        declared: mine.filter((s) => s.status !== 'REJECTED').reduce((t, s) => t + Number(s._sum.amount ?? 0), 0),
        approved: mine.filter((s) => s.status === 'APPROVED').reduce((t, s) => t + Number(s._sum.approvedAmount ?? 0), 0),
        pendingReview: mine.some((s) => s.status === 'SUBMITTED'),
        priorIncome: toPriorIncome(priorOf.get(p.id) ?? null),
      };
    });
  }
}
