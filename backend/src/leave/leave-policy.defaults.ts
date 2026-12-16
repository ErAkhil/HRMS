import type { LeaveAccrual, LeaveType } from '@prisma/client';

export type EffectivePolicy = {
  leaveType: LeaveType;
  label: string;
  allowance: number;
  unlimited: boolean;
  paid: boolean;
  requiresApproval: boolean;
  active: boolean;
  accrual: LeaveAccrual;
  prorate: boolean;
  carryForwardMax: number;
};

type Defaults = Omit<EffectivePolicy, 'leaveType' | 'accrual' | 'prorate' | 'carryForwardMax'>;

// Matches the entitlements the app used before policies existed, so nothing changes until HR edits a policy.
export const DEFAULT_POLICIES: Record<LeaveType, Defaults> = {
  ANNUAL: { label: 'Annual Leave', allowance: 24, unlimited: false, paid: true, requiresApproval: true, active: true },
  SICK: { label: 'Sick Leave', allowance: 12, unlimited: false, paid: true, requiresApproval: true, active: true },
  CASUAL: { label: 'Casual Leave', allowance: 6, unlimited: false, paid: true, requiresApproval: true, active: true },
  MATERNITY: { label: 'Maternity Leave', allowance: 0, unlimited: true, paid: true, requiresApproval: true, active: true },
  PATERNITY: { label: 'Paternity Leave', allowance: 0, unlimited: true, paid: true, requiresApproval: true, active: true },
  UNPAID: { label: 'Leave Without Pay', allowance: 0, unlimited: true, paid: false, requiresApproval: true, active: true },
  OTHER: { label: 'Other Leave', allowance: 0, unlimited: true, paid: true, requiresApproval: true, active: true },
  WORK_FROM_HOME: { label: 'Work From Home', allowance: 0, unlimited: true, paid: true, requiresApproval: false, active: true },
  RESTRICTED_HOLIDAY: { label: 'Restricted Holiday', allowance: 3, unlimited: false, paid: true, requiresApproval: true, active: true },
  // The balance is the comp-off credits earned by working off days, not an allowance.
  COMP_OFF: { label: 'Comp Off', allowance: 0, unlimited: false, paid: true, requiresApproval: true, active: true },
};

export const LEAVE_TYPES = Object.keys(DEFAULT_POLICIES) as LeaveType[];

/** Work-from-home is attendance at another location, never time off. */
export const isRemote = (type: LeaveType) => type === 'WORK_FROM_HOME';
