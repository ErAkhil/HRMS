import { BadRequestException, ConflictException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { eachDay, toDate, toKey, todayIn, weekday } from '../leave/leave-dates';
import { monthSalary, monthlyPay, payDays, payrollTotals } from './payroll.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Injectable()
export class PayrollService {
  constructor(private prisma: PrismaService) {}

  async getPayrollRuns(user: JwtPayload) {
    const rows = await this.prisma.payrollRun.findMany({
      where: { orgId: user.orgId },
      include: { _count: { select: { payslips: true } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    return rows.map((r) => ({
      ...r,
      totalGross: Number(r.totalGross),
      totalNet: Number(r.totalNet),
      totalDeductions: Number(r.totalDeductions),
      processedAt: r.processedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async getLatestRunPayslips(user: JwtPayload) {
    const latestRun = await this.prisma.payrollRun.findFirst({
      where: { orgId: user.orgId, status: 'PROCESSED' },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    if (!latestRun) return [];

    const rows = await this.prisma.payslip.findMany({
      where: { payrollRunId: latestRun.id },
      include: {
        employee: { select: { firstName: true, lastName: true, title: true, avatarUrl: true } },
      },
      orderBy: { netPay: 'desc' },
    });

    return rows.map((p) => ({
      id: p.id,
      employeeName: `${p.employee.firstName} ${p.employee.lastName}`,
      employeeTitle: p.employee.title ?? '—',
      avatarUrl: p.employee.avatarUrl,
      basicSalary: Number(p.basicSalary),
      hra: Number(p.hra),
      allowances: Number(p.allowances),
      grossPay: Number(p.grossPay),
      taxDeduction: Number(p.taxDeduction),
      pfDeduction: Number(p.pfDeduction),
      otherDeductions: Number(p.otherDeductions),
      netPay: Number(p.netPay),
      status: latestRun.status,
    }));
  }

  async getMyPayslips(user: JwtPayload) {
    if (!user.employeeId) return [];
    const rows = await this.prisma.payslip.findMany({
      where: { employeeId: user.employeeId },
      include: { payrollRun: { select: { month: true, year: true, status: true } } },
      // By pay month: an older month can be run after a newer one.
      orderBy: [{ payrollRun: { year: 'desc' } }, { payrollRun: { month: 'desc' } }],
    });
    // Decimal serializes to a JSON string; payslip pages do arithmetic on these.
    return rows.map((p) => ({
      ...p,
      basicSalary: Number(p.basicSalary),
      hra: Number(p.hra),
      allowances: Number(p.allowances),
      grossPay: Number(p.grossPay),
      taxDeduction: Number(p.taxDeduction),
      pfDeduction: Number(p.pfDeduction),
      otherDeductions: Number(p.otherDeductions),
      netPay: Number(p.netPay),
    }));
  }

  async getPayslip(id: string, user: JwtPayload) {
    const payslip = await this.prisma.payslip.findFirst({
      where: { id, employee: { orgId: user.orgId } },
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, employeeCode: true,
            email: true, title: true,
            department: { select: { name: true } },
            org: { select: { name: true, address: true, taxId: true } },
          },
        },
        payrollRun: true,
      },
    });

    if (!payslip) throw new NotFoundException('Payslip not found');

    const isOwner = payslip.employeeId === user.employeeId;
    const isHr = ['SUPER_ADMIN', 'HR_ADMIN'].includes(user.role);
    if (!isOwner && !isHr) throw new ForbiddenException();

    return payslip;
  }

  async runPayroll(month: number, year: number, user: JwtPayload) {
    const { orgId } = user;
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true, workDays: true } });
    const first = `${year}-${String(month).padStart(2, '0')}-01`;
    const last = toKey(new Date(Date.UTC(year, month, 0)));
    if (first > todayIn(org.timezone)) throw new BadRequestException('Payroll can only be run for a month that has started');

    const existing = await this.prisma.payrollRun.findUnique({ where: { orgId_month_year: { orgId, month, year } }, select: { id: true } });
    if (existing) throw new ConflictException('Payroll has already been run for this month');

    const inMonth = { gte: toDate(first), lte: toDate(last) };
    const [employees, holidays] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          orgId,
          startDate: { lte: inMonth.lte },
          OR: [{ isActive: true, endDate: null }, { endDate: { gte: inMonth.gte } }],
        },
        select: {
          id: true, salary: true, startDate: true, endDate: true,
          // The month is paid at the rates in force on its days, from the salary history.
          salaryRevisions: { select: { annualSalary: true, effectiveFrom: true } },
          leaveRequests: {
            where: { status: 'APPROVED', leaveType: 'UNPAID', startDate: { lte: inMonth.lte }, endDate: { gte: inMonth.gte } },
            select: { startDate: true, endDate: true, halfDay: true },
          },
        },
      }),
      this.prisma.holiday.findMany({ where: { orgId, optional: false, date: inMonth }, select: { date: true } }),
    ]);
    if (!employees.length) throw new BadRequestException('Nobody was employed in this month');

    const closed = new Set(holidays.map((h) => toKey(h.date)));
    const workingDays = [...eachDay(first, last)].filter((d) => org.workDays.includes(weekday(d)) && !closed.has(d));
    const pay = employees.map((e) => {
      const revisions = e.salaryRevisions.map((r) => ({ annualSalary: Number(r.annualSalary), effectiveFrom: toKey(r.effectiveFrom) }));
      const { annualSalary } = monthSalary(revisions, { first, last }, e, Number(e.salary));
      return { employeeId: e.id, ...monthlyPay(annualSalary, payDays(workingDays, e, e.leaveRequests)) };
    });

    return this.prisma.payrollRun.create({
      data: {
        orgId, month, year,
        status: 'PROCESSED',
        ...payrollTotals(pay),
        processedAt: new Date(),
        payslips: { create: pay },
      },
    });
  }

  async getInsights(user: JwtPayload) {
    const [payrollRuns, headcount] = await Promise.all([
      this.prisma.payrollRun.findMany({
        where: { orgId: user.orgId, status: 'PROCESSED' },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
      }),
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
    ]);

    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const trend = payrollRuns.slice(-6).map((r) => ({
      label: monthNames[r.month - 1] ?? `M${r.month}`,
      total: Number(r.totalGross),
      net: Number(r.totalNet),
      deductions: Number(r.totalDeductions),
    }));

    const latestRun = payrollRuns[payrollRuns.length - 1] ?? null;
    const latestTotal = latestRun ? Number(latestRun.totalGross) : 0;
    const latestNet = latestRun ? Number(latestRun.totalNet) : 0;
    const latestDeductions = latestRun ? Number(latestRun.totalDeductions) : 0;
    let avgSalary = 0;
    let deptCosts: { dept: string; grossTotal: number; count: number }[] = [];
    if (latestRun) {
      const payslips = await this.prisma.payslip.findMany({
        where: { payrollRunId: latestRun.id },
        select: { grossPay: true, employee: { select: { department: { select: { name: true } } } } },
      });
      const deptMap = new Map<string, { grossTotal: number; count: number }>();
      for (const p of payslips) {
        const name = p.employee.department?.name ?? 'Other';
        const d = deptMap.get(name) ?? { grossTotal: 0, count: 0 };
        deptMap.set(name, { grossTotal: d.grossTotal + Number(p.grossPay), count: d.count + 1 });
      }
      deptCosts = Array.from(deptMap.entries())
        .map(([dept, d]) => ({ dept, ...d }))
        .sort((a, b) => b.grossTotal - a.grossTotal);
      avgSalary = payslips.length > 0 ? Math.round(latestTotal / payslips.length) : 0;
    }

    return { trend, latestTotal, latestNet, latestDeductions, avgSalary, headcount, deptCosts, hasData: payrollRuns.length > 0 };
  }

  async getPayrollSummaryForMonth(month: number, year: number, user: JwtPayload) {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    
    const payrollRun = await this.prisma.payrollRun.findFirst({
      where: {
        orgId: user.orgId,
        month,
        year,
      },
      include: {
        _count: { select: { payslips: true } },
      },
    });

    if (!payrollRun) {
      return null;
    }

    return {
      month,
      year,
      monthName: monthNames[month - 1] ?? `Month ${month}`,
      totalGross: Number(payrollRun.totalGross),
      totalNet: Number(payrollRun.totalNet),
      totalDeductions: Number(payrollRun.totalDeductions),
      employeeCount: payrollRun._count.payslips,
      status: payrollRun.status,
      processedAt: payrollRun.processedAt?.toISOString() ?? null,
    };
  }
}

