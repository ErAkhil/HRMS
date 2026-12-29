import type { ApprovalStepKind, HalfDayPeriod, LeaveStatus, LeaveType, UserRole } from "@prisma/client";
import { DEFAULT_SCHEDULE, type ScheduleRule } from "../../src/attendance/attendance-status.logic";
import { DEFAULT_POLICIES, LEAVE_TYPES, type EffectivePolicy } from "../../src/leave/leave-policy.defaults";
import { dayKey, HISTORY_START, type Ctx, type Emp, type Org } from "./context";
import { planAtLeast } from "./time-util";

export type TimeEmp = Emp & { startDay: string; endDay: string | null; idleExempt: boolean; chainId: string | null; rule: ScheduleRule };
export type ChainStep = { position: number; kind: ApprovalStepKind; role: UserRole | null; userId: string | null; autoApprove: boolean };
export type StoredLeave = {
  id: string; employeeId: string; leaveType: LeaveType; start: string; end: string; days: number; halfDay: boolean;
  halfDayPeriod: HalfDayPeriod | null; status: LeaveStatus; demo: boolean;
};

export type TimeOrg = {
  org: Org;
  /** People with any days to fill: active staff and leavers with a last day inside the history. */
  emps: TimeEmp[];
  byEmp: Map<string, TimeEmp>;
  /** Active users with an employee record, by user id. */
  users: Map<string, { role: UserRole; empId: string }>;
  workDays: number[];
  /** Holidays that close the office (optional ones are working days). */
  offDays: Set<string>;
  optionalDays: Set<string>;
  advanced: boolean;
  idle: boolean;
  settings: { minHours: number; idleAlertMinutes: number; compOffFull: number; compOffHalf: number; compOffValid: number };
  office: { name: string; address: string; latitude: number; longitude: number } | null;
  /** Days that already have attendance not written by this script; never touched. */
  foreignDays: Map<string, Set<string>>;
  /** Every day with attendance, this script's included, so new leave never lands on a day already worked. */
  recordedDays: Map<string, Set<string>>;
  leave: StoredLeave[];
  chains: Map<string, ChainStep[]>;
  defaultChain: ChainStep[] | null;
  policies: Record<LeaveType, EffectivePolicy>;
};

const isDemo = (id: string) => id.startsWith("demo_");

export async function loadTimeOrgs(ctx: Ctx): Promise<TimeOrg[]> {
  const out: TimeOrg[] = [];
  for (const org of ctx.orgs) {
    const [o, extra, holidays, offices, chains, attendance, leave, policies] = await Promise.all([
      ctx.db.organization.findUniqueOrThrow({
        where: { id: org.id },
        select: {
          workDays: true, attendanceMinHours: true, idleAlertMinutes: true, compOffFullDayMinutes: true, compOffHalfDayMinutes: true, compOffValidDays: true,
          workSchedules: { where: { isDefault: true }, take: 1 },
        },
      }),
      ctx.db.employee.findMany({
        where: { orgId: org.id },
        select: { id: true, endDate: true, idleExempt: true, approvalChainId: true, workSchedule: true },
      }),
      ctx.db.holiday.findMany({ where: { orgId: org.id }, select: { date: true, optional: true } }),
      ctx.db.officeLocation.findMany({ where: { orgId: org.id, isActive: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1 }),
      ctx.db.approvalChain.findMany({ where: { orgId: org.id }, include: { steps: { orderBy: { position: "asc" } } } }),
      ctx.db.attendanceRecord.findMany({
        where: { employee: { orgId: org.id }, date: { gte: new Date(`${HISTORY_START}T00:00:00Z`) } },
        select: { id: true, employeeId: true, date: true },
      }),
      ctx.db.leaveRequest.findMany({
        where: { employee: { orgId: org.id } },
        select: { id: true, employeeId: true, leaveType: true, startDate: true, endDate: true, days: true, halfDay: true, halfDayPeriod: true, status: true },
      }),
      ctx.db.leavePolicy.findMany({ where: { orgId: org.id } }),
    ]);
    const extraOf = new Map(extra.map((e) => [e.id, e]));
    const fallback: ScheduleRule = o.workSchedules[0] ?? DEFAULT_SCHEDULE;
    const emps: TimeEmp[] = org.everyone.map((e) => {
      const x = extraOf.get(e.id);
      return {
        ...e,
        startDay: dayKey(e.startDate),
        endDay: x?.endDate ? dayKey(x.endDate) : null,
        idleExempt: x?.idleExempt ?? false,
        chainId: x?.approvalChainId ?? null,
        rule: x?.workSchedule ?? fallback,
      };
    }).filter((e) => e.isActive || (e.endDay !== null && e.endDay >= HISTORY_START));

    const foreignDays = new Map<string, Set<string>>();
    const recordedDays = new Map<string, Set<string>>();
    const note = (map: Map<string, Set<string>>, a: (typeof attendance)[number]) => {
      const set = map.get(a.employeeId) ?? new Set<string>();
      set.add(dayKey(a.date));
      map.set(a.employeeId, set);
    };
    for (const a of attendance) {
      note(recordedDays, a);
      if (!isDemo(a.id)) note(foreignDays, a);
    }
    const stepsOf = (c: (typeof chains)[number]): ChainStep[] =>
      c.steps.map((s) => ({ position: s.position, kind: s.kind, role: s.role, userId: s.userId, autoApprove: s.autoApprove }));
    const byType = new Map(policies.map((p) => [p.leaveType, p]));
    const advanced = planAtLeast(org.plan, "PRO");
    const merged = Object.fromEntries(LEAVE_TYPES.map((type): [LeaveType, EffectivePolicy] => {
      const row = byType.get(type);
      const d = DEFAULT_POLICIES[type];
      const p: EffectivePolicy = row
        ? { leaveType: type, label: d.label, allowance: Number(row.allowance), unlimited: row.unlimited, paid: row.paid, requiresApproval: row.requiresApproval,
          active: row.active, accrual: row.accrual, prorate: row.prorate, carryForwardMax: Number(row.carryForwardMax) }
        : { leaveType: type, ...d, accrual: "YEARLY", prorate: false, carryForwardMax: 0 };
      return [type, type === "COMP_OFF" && !advanced ? { ...p, active: false } : p];
    })) as Record<LeaveType, EffectivePolicy>;

    out.push({
      org,
      emps,
      byEmp: new Map(emps.map((e) => [e.id, e])),
      users: new Map(org.employees.map((e) => [e.userId, { role: e.role, empId: e.id }])),
      workDays: o.workDays,
      offDays: new Set(holidays.filter((h) => !h.optional).map((h) => dayKey(h.date))),
      optionalDays: new Set(holidays.filter((h) => h.optional).map((h) => dayKey(h.date))),
      advanced,
      idle: planAtLeast(org.plan, "PRO_MAX"),
      settings: {
        minHours: Number(o.attendanceMinHours), idleAlertMinutes: o.idleAlertMinutes,
        compOffFull: o.compOffFullDayMinutes, compOffHalf: o.compOffHalfDayMinutes, compOffValid: o.compOffValidDays,
      },
      office: offices[0] ? { name: offices[0].name, address: offices[0].address, latitude: offices[0].latitude, longitude: offices[0].longitude } : null,
      foreignDays,
      recordedDays,
      leave: leave.map((l) => ({
        id: l.id, employeeId: l.employeeId, leaveType: l.leaveType, start: dayKey(l.startDate), end: dayKey(l.endDate), days: Number(l.days),
        halfDay: l.halfDay, halfDayPeriod: l.halfDayPeriod, status: l.status, demo: isDemo(l.id),
      })),
      chains: new Map(chains.map((c) => [c.id, stepsOf(c)])),
      defaultChain: (() => {
        const d = chains.find((c) => c.isDefault);
        return d ? stepsOf(d) : null;
      })(),
      policies: merged,
    });
  }
  return out;
}
