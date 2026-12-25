import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { manageableEmployees } from '../attendance/attendance-scope';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { CreateGoalDto } from './dto/create-goal.dto';

@Injectable()
export class PerformanceService {
  constructor(private prisma: PrismaService) {}

  /**
   * Whose individual scores this user may see: null means the whole company (HR and super admins), otherwise
   * a manager's direct reports, or nobody without an employee profile. Averages and counts stay company-wide.
   */
  private async individualsVisibleTo(user: JwtPayload): Promise<Set<string> | null> {
    if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return null;
    const scope = manageableEmployees(user);
    if (!scope) return new Set();
    const rows = await this.prisma.employee.findMany({ where: scope, select: { id: true } });
    return new Set(rows.map((r) => r.id));
  }

  async getMyGoals(user: JwtPayload) {
    if (!user.employeeId) return [];
    const rows = await this.prisma.goal.findMany({
      where: { employeeId: user.employeeId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((g) => ({
      id: g.id, title: g.title, description: g.description,
      status: g.status, progress: g.progress,
      dueDate: g.dueDate?.toISOString() ?? null,
    }));
  }

  async createGoal(dto: CreateGoalDto, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    return this.prisma.goal.create({
      data: {
        employeeId: user.employeeId,
        title: dto.title,
        description: dto.description,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
    });
  }

  async updateGoalProgress(goalId: string, progress: number, user: JwtPayload) {
    if (!user.employeeId) throw new BadRequestException('No employee profile');
    const { count } = await this.prisma.goal.updateMany({
      where: { id: goalId, employeeId: user.employeeId },
      data: {
        progress,
        status: progress >= 100 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
      },
    });
    if (count === 0) throw new NotFoundException('Goal not found');
    return { success: true };
  }

  async getAnalytics(user: JwtPayload) {
    const visible = await this.individualsVisibleTo(user);
    const canSee = (id: string) => visible === null || visible.has(id);
    const reviews = await this.prisma.performanceReview.findMany({
      // People who have left no longer count towards averages, the distribution or top performers.
      where: { reviewee: { orgId: user.orgId, isActive: true }, status: 'COMPLETED', score: { not: null } },
      include: {
        reviewee: {
          select: { id: true, firstName: true, lastName: true, avatarUrl: true, department: { select: { name: true } } },
        },
      },
      orderBy: { completedAt: 'desc' },
    });

    const seenIds = new Set<string>();
    const employees: { id: string; name: string; dept: string; avatarUrl: string | null; score: number }[] = [];
    for (const r of reviews) {
      if (!seenIds.has(r.revieweeId) && r.score !== null) {
        seenIds.add(r.revieweeId);
        employees.push({
          id: r.revieweeId,
          name: `${r.reviewee.firstName} ${r.reviewee.lastName}`,
          dept: r.reviewee.department?.name ?? '—',
          avatarUrl: r.reviewee.avatarUrl,
          score: r.score,
        });
      }
    }

    const deptMap = new Map<string, { scores: number[]; topName: string; topScore: number }>();
    for (const emp of employees) {
      const d = deptMap.get(emp.dept) ?? { scores: [], topName: '—', topScore: 0 };
      d.scores.push(emp.score);
      // A manager only learns which of their own direct reports scores best in a department.
      if (canSee(emp.id) && emp.score > d.topScore) { d.topName = emp.name; d.topScore = emp.score; }
      deptMap.set(emp.dept, d);
    }

    const departments = Array.from(deptMap.entries()).map(([name, d]) => ({
      name,
      headcount: d.scores.length,
      avgScore: d.scores.length > 0 ? Math.round((d.scores.reduce((a, b) => a + b, 0) / d.scores.length) * 10) / 10 : 0,
      topPerformer: d.topName,
    })).sort((a, b) => b.avgScore - a.avgScore);

    const buckets = [
      { label: 'Exceptional', range: '91–100', min: 91, max: 100 },
      { label: 'Above Average', range: '81–90', min: 81, max: 90 },
      { label: 'Average', range: '71–80', min: 71, max: 80 },
      { label: 'Below Average', range: '61–70', min: 61, max: 70 },
      { label: 'Needs Improvement', range: '≤60', min: 0, max: 60 },
    ];

    const distribution = buckets.map((b) => {
      const count = employees.filter((e) => e.score >= b.min && e.score <= b.max).length;
      return { label: b.label, range: b.range, count, pct: employees.length > 0 ? Math.round((count / employees.length) * 100) : 0 };
    });

    const topPerformers = employees.filter((e) => canSee(e.id)).sort((a, b) => b.score - a.score).slice(0, 5);
    const companyAvg = employees.length > 0
      ? Math.round((employees.reduce((s, e) => s + e.score, 0) / employees.length) * 10) / 10
      : 0;

    return { departments, distribution, topPerformers, companyAvg, reviewedCount: employees.length };
  }

  async getTeamSummary(user: JwtPayload) {
    const visible = await this.individualsVisibleTo(user);
    // Goal titles are personal, so goals and their counts cover only the people this user manages.
    const scope = manageableEmployees(user);
    const openGoals: Prisma.GoalWhereInput | null = scope && { employee: { ...scope, isActive: true }, status: { not: 'COMPLETED' } };
    const [employees, goals, openGoalCount, onTrackGoals, totalReviews, completedReviews] = await Promise.all([
      this.prisma.employee.findMany({
        where: { orgId: user.orgId, isActive: true },
        select: {
          id: true, firstName: true, lastName: true, avatarUrl: true, title: true,
          department: { select: { name: true } },
          reviews: {
            where: { status: 'COMPLETED', score: { not: null } },
            orderBy: { completedAt: 'desc' },
            take: 1,
            select: { score: true },
          },
        },
      }),
      openGoals ? this.prisma.goal.findMany({
        where: openGoals,
        select: {
          id: true, title: true, progress: true, status: true,
          employee: { select: { department: { select: { name: true } } } },
        },
        orderBy: [{ progress: 'desc' }, { id: 'asc' }],
        take: 10,
      }) : null,
      openGoals ? this.prisma.goal.count({ where: openGoals }) : 0,
      openGoals ? this.prisma.goal.count({ where: { ...openGoals, progress: { gte: 50 } } }) : 0,
      this.prisma.performanceReview.count({ where: { reviewee: { orgId: user.orgId } } }),
      this.prisma.performanceReview.count({ where: { reviewee: { orgId: user.orgId }, status: 'COMPLETED' } }),
    ]);

    const teamMembers = employees.map((e) => ({
      id: e.id, name: `${e.firstName} ${e.lastName}`,
      avatarUrl: e.avatarUrl, role: e.title,
      dept: e.department?.name ?? '—',
      score: e.reviews[0]?.score ?? null,
    }));

    const scored = teamMembers.filter((m) => m.score !== null) as (typeof teamMembers[0] & { score: number })[];
    const avgScore = scored.length > 0 ? Math.round((scored.reduce((s, m) => s + m.score, 0) / scored.length) * 10) / 10 : 0;

    const distribution = [
      { bucket: '90–100', min: 90, max: 100 }, { bucket: '80–89', min: 80, max: 89 },
      { bucket: '70–79', min: 70, max: 79 }, { bucket: '60–69', min: 60, max: 69 },
      { bucket: '<60', min: 0, max: 59 },
    ].map(({ bucket, min, max }) => ({
      bucket, count: scored.filter((m) => m.score >= min && m.score <= max).length,
    }));

    // The average and distribution above cover the whole company; lists with names only people this user may see.
    const named = visible === null ? teamMembers : teamMembers.filter((m) => visible.has(m.id));
    const namedScored = visible === null ? scored : scored.filter((m) => visible.has(m.id));
    const needAttention = namedScored.filter((m) => m.score < 75).sort((a, b) => a.score - b.score);
    const topPerformers = [...namedScored].sort((a, b) => b.score - a.score).slice(0, 5);

    return {
      teamMembers: named.slice(0, 10), memberCount: named.length, topPerformers,
      teamGoals: (goals ?? []).map((g) => ({ id: g.id, title: g.title, dept: g.employee.department?.name ?? '—', progress: g.progress, status: g.status })),
      avgScore, onTrackGoals,
      openGoals: openGoalCount, completedReviews, totalReviews, distribution,
      attentionCount: needAttention.length,
      attentionEmployees: needAttention.slice(0, 5).map((m) => ({ name: m.name, score: m.score, dept: m.dept })),
    };
  }
}
