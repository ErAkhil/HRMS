import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AttendanceService } from '../attendance/attendance.service';
import { todayIn } from '../leave/leave-dates';
import { orgTimeZone } from '../meetings/org-time-zone';
import { isOverdue } from '../tasks/task-summary.logic';
import { LeaveBalanceService } from '../leave/leave-balance.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Injectable()
export class AiContextService {
  constructor(private prisma: PrismaService, private leaveBalances: LeaveBalanceService, private attendance: AttendanceService) {}

  private async annualRemaining(user: JwtPayload): Promise<number | null> {
    if (!user.employeeId) return null;
    const balances = await this.leaveBalances.forEmployee(user.employeeId, user.orgId, new Date().getUTCFullYear());
    return balances.find((b) => b.leaveType === 'ANNUAL')?.remaining ?? null;
  }

  private getRoleCapabilities(role: string): string {
    switch (role) {
      case 'SUPER_ADMIN':
        return 'Super admin access: everything an HR admin can do in their own company, plus creating companies and changing their plans. No access to the people or data of other companies.';
      case 'HR_ADMIN':
        return 'HR Admin access: manage all employees, run payroll, approve/reject leave, manage recruitment, view all reports, configure org settings.';
      case 'MANAGER':
        return 'Manager access: view and manage team members, approve team leave requests, assign tasks, view team attendance and performance, conduct performance reviews for direct reports.';
      case 'EMPLOYEE':
        return 'Employee access: view own profile and payslips, apply for leave, check in/out attendance, view own tasks and performance goals, access learning modules.';
      default:
        return 'Standard employee access.';
    }
  }

  async getContext(user: JwtPayload): Promise<string> {
    const timeZone = await orgTimeZone(this.prisma, user.orgId);
    const today = todayIn(timeZone);

    const taskSelect = { status: true, dueDate: true } as const;
    type TaskRow = { status: string; dueDate: Date | null };

    const isManager =
      user.role === 'MANAGER' || user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

    const [employee, tasks, annualRemaining, attendance, teamSize] = await Promise.all([
      user.employeeId
        ? this.prisma.employee.findFirst({
            where: { id: user.employeeId, orgId: user.orgId },
            include: { department: { select: { name: true } } },
          })
        : Promise.resolve(null),

      user.employeeId
        ? (this.prisma.task.findMany({
            where: { orgId: user.orgId, assigneeId: user.employeeId },
            select: taskSelect,
          }) as Promise<TaskRow[]>)
        : Promise.resolve([] as TaskRow[]),

      this.annualRemaining(user),

      this.attendance.getMyTodayStatus(user),

      isManager && user.employeeId
        ? this.prisma.employee.count({
            where: { managerId: user.employeeId, orgId: user.orgId, isActive: true },
          })
        : Promise.resolve(null),
    ]);

    const pending = tasks.filter(
      (t) => t.status === 'TODO' || t.status === 'IN_PROGRESS',
    ).length;

    const overdue = tasks.filter((t) => isOverdue(t, today)).length;

    const attendanceStatus = attendance?.checkIn
      ? attendance.checkOut
        ? 'Checked out for the day'
        : 'Currently checked in'
      : 'Not checked in today';

    const fullName = employee
      ? `${employee.firstName} ${employee.lastName}`
      : user.email.split('@')[0];

    const dateStr = new Date().toLocaleDateString('en-US', {
      timeZone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });

    const capabilities = this.getRoleCapabilities(user.role);
    const teamInfo = teamSize !== null ? `\n- Direct reports: ${teamSize} team members` : '';

    return `Current user context:
- Name: ${fullName}
- Role: ${user.role}
- Organization: ${user.orgName} (Plan: ${user.plan})
- Department: ${employee?.department?.name ?? 'Unknown'}
- Permissions: ${capabilities}${teamInfo}

Today's live data (${dateStr}):
- Attendance: ${attendanceStatus}
- Pending tasks: ${pending}
- Overdue tasks: ${overdue}
- Annual leave remaining: ${annualRemaining === null ? 'N/A' : `${annualRemaining} days`}

IMPORTANT: Only answer questions the user has permission to based on their role. Do not reveal data about other employees unless the user has HR_ADMIN, MANAGER (for their direct reports), or SUPER_ADMIN role. Always scope responses to what is relevant for this user's role in the HRMS.`;
  }

  async getInsights(user: JwtPayload) {
    if (!user.employeeId) {
      return { overdueTasks: 0, pendingTasks: 0, annualLeaveRemaining: null as number | null, checkedIn: false };
    }

    const [timeZone, tasks, annualLeaveRemaining, attendance] = await Promise.all([
      orgTimeZone(this.prisma, user.orgId),
      this.prisma.task.findMany({
        where: { orgId: user.orgId, assigneeId: user.employeeId },
        select: { status: true, dueDate: true },
      }),
      this.annualRemaining(user),
      this.attendance.getMyTodayStatus(user),
    ]);

    const today = todayIn(timeZone);
    const overdueTasks = tasks.filter((t) => isOverdue(t, today)).length;

    const pendingTasks = tasks.filter(
      (t) => t.status === 'TODO' || t.status === 'IN_PROGRESS',
    ).length;


    return { overdueTasks, pendingTasks, annualLeaveRemaining, checkedIn: !!attendance?.checkIn };
  }
}
