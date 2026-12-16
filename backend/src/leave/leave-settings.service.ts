import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { LeavePolicy, LeaveType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from '../plan/plan.service';
import { AuditService } from '../audit/audit.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { DEFAULT_POLICIES, LEAVE_TYPES, type EffectivePolicy } from './leave-policy.defaults';
import type { UpdateLeavePolicyDto, UpdateLeaveWindowDto } from './dto/update-leave-policy.dto';

export type LeaveOrgContext = {
  timezone: string;
  workDays: number[];
  leaveBackdateDays: number;
  leaveAheadDays: number;
  /** PRO and above: proration, monthly accrual and carry-forward take effect. */
  advanced: boolean;
  policies: Record<LeaveType, EffectivePolicy>;
};

const ADVANCED_FIELDS = ['accrual', 'prorate', 'carryForwardMax'] as const;

function merge(type: LeaveType, row: LeavePolicy | undefined): EffectivePolicy {
  const d = DEFAULT_POLICIES[type];
  if (!row) return { leaveType: type, ...d, accrual: 'YEARLY', prorate: false, carryForwardMax: 0 };
  return {
    leaveType: type,
    label: d.label,
    allowance: Number(row.allowance),
    unlimited: row.unlimited,
    paid: row.paid,
    requiresApproval: row.requiresApproval,
    active: row.active,
    accrual: row.accrual,
    prorate: row.prorate,
    carryForwardMax: Number(row.carryForwardMax),
  };
}

@Injectable()
export class LeaveSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly audit: AuditService,
  ) {}

  async policies(orgId: string): Promise<Record<LeaveType, EffectivePolicy>> {
    const rows = await this.prisma.leavePolicy.findMany({ where: { orgId } });
    const byType = new Map(rows.map((r) => [r.leaveType, r]));
    return Object.fromEntries(LEAVE_TYPES.map((t) => [t, merge(t, byType.get(t))])) as Record<LeaveType, EffectivePolicy>;
  }

  async context(orgId: string): Promise<LeaveOrgContext> {
    const [org, policies, advanced] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: orgId },
        select: { timezone: true, workDays: true, leaveBackdateDays: true, leaveAheadDays: true },
      }),
      this.policies(orgId),
      this.plans.hasPlan(orgId, 'PRO'),
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    // Comp-off credits are earned only on PRO, so the leave type can't be used below it.
    if (!advanced) policies.COMP_OFF = { ...policies.COMP_OFF, active: false };
    return { ...org, advanced, policies };
  }

  async overview(orgId: string) {
    const ctx = await this.context(orgId);
    return {
      advanced: ctx.advanced,
      leaveBackdateDays: ctx.leaveBackdateDays,
      leaveAheadDays: ctx.leaveAheadDays,
      policies: LEAVE_TYPES.map((t) => ctx.policies[t]),
    };
  }

  async updatePolicy(type: LeaveType, dto: UpdateLeavePolicyDto, user: JwtPayload, ipAddress: string) {
    if (!LEAVE_TYPES.includes(type)) throw new BadRequestException('Unknown leave type');
    const current = (await this.policies(user.orgId))[type];

    const touchesAdvanced = ADVANCED_FIELDS.some((f) => dto[f] !== undefined && dto[f] !== current[f]);
    if (touchesAdvanced && !(await this.plans.hasPlan(user.orgId, 'PRO'))) {
      throw new ForbiddenException({
        message: 'Accrual, proration and carry-forward require the PRO plan or higher',
        code: 'PLAN_REQUIRED',
        requiredPlan: 'PRO',
      });
    }
    if (type === 'COMP_OFF' && (dto.unlimited === true || (dto.allowance !== undefined && dto.allowance !== current.allowance))) {
      throw new BadRequestException('Comp off balance comes from days earned, so it has no allowance');
    }
    if (type === 'WORK_FROM_HOME' && dto.unlimited === false) {
      throw new BadRequestException('Work from home never uses a leave balance');
    }
    if (dto.allowance !== undefined && dto.allowance * 2 !== Math.round(dto.allowance * 2)) {
      throw new BadRequestException('Allowances are in whole or half days');
    }

    const next = { ...current, ...dto };
    const data: Omit<Prisma.LeavePolicyUncheckedCreateInput, 'orgId' | 'leaveType'> = {
      allowance: next.allowance,
      unlimited: next.unlimited,
      paid: next.paid,
      requiresApproval: next.requiresApproval,
      active: next.active,
      accrual: next.accrual,
      prorate: next.prorate,
      carryForwardMax: next.carryForwardMax,
    };
    await this.prisma.leavePolicy.upsert({
      where: { orgId_leaveType: { orgId: user.orgId, leaveType: type } },
      create: { orgId: user.orgId, leaveType: type, ...data },
      update: data,
    });

    const changed = (Object.keys(dto) as (keyof UpdateLeavePolicyDto)[]).filter((k) => dto[k] !== current[k]);
    if (changed.length) {
      await this.audit.log(user, {
        action: 'leave.policy_updated',
        resource: `Leave policy ${current.label}`,
        details: changed.map((k) => `${k}: ${String(current[k])} → ${String(dto[k])}`).join(', '),
        ipAddress,
      });
    }
    return merge(type, await this.prisma.leavePolicy.findUnique({
      where: { orgId_leaveType: { orgId: user.orgId, leaveType: type } },
    }) ?? undefined);
  }

  async updateWindow(dto: UpdateLeaveWindowDto, user: JwtPayload, ipAddress: string) {
    const org = await this.prisma.organization.update({
      where: { id: user.orgId },
      data: dto,
      select: { leaveBackdateDays: true, leaveAheadDays: true },
    });
    await this.audit.log(user, {
      action: 'leave.window_updated',
      resource: 'Leave booking window',
      details: `Back ${org.leaveBackdateDays} days, ahead ${org.leaveAheadDays} days`,
      ipAddress,
    });
    return org;
  }
}
