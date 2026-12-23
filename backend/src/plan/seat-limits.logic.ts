import type { Plan } from '@prisma/client';

/** Active employees each plan includes; null is unlimited. Matches the pricing page. */
export const SEAT_LIMITS: Record<Plan, number | null> = { BASIC: 10, PRO: 100, PRO_PLUS: 500, PRO_MAX: null };

const WARN_SHARE = 0.8;
const GRACE_SHARE = 0.1;
const MIN_GRACE = 2;

export type SeatState = {
  plan: Plan;
  /** Null on unlimited plans. */
  limit: number | null;
  used: number;
  /** Extra people allowed past the limit before adding is refused. */
  grace: number;
  /** From 80% of the limit. */
  warn: boolean;
  /** At or past the limit: adding still works inside the grace, with a warning. */
  overLimit: boolean;
  /** Limit plus grace reached: nobody new can be added. */
  blocked: boolean;
  /** How many more can be added before that; null on unlimited plans. */
  remainingBeforeBlock: number | null;
};

export function seatLimit(plan: Plan): number | null {
  return SEAT_LIMITS[plan];
}

export function seatGrace(limit: number | null): number {
  return limit === null ? 0 : Math.max(MIN_GRACE, Math.ceil(limit * GRACE_SHARE));
}

export function seatState(used: number, plan: Plan): SeatState {
  const limit = seatLimit(plan);
  if (limit === null) {
    return { plan, limit, used, grace: 0, warn: false, overLimit: false, blocked: false, remainingBeforeBlock: null };
  }
  const grace = seatGrace(limit);
  const cap = limit + grace;
  return {
    plan,
    limit,
    used,
    grace,
    warn: used >= Math.ceil(limit * WARN_SHARE),
    overLimit: used >= limit,
    blocked: used >= cap,
    remainingBeforeBlock: Math.max(0, cap - used),
  };
}

/** Whether `adding` more active people fit. People already active are never affected. */
export function canAddSeats(used: number, adding: number, plan: Plan): boolean {
  const limit = seatLimit(plan);
  return limit === null || used + adding <= limit + seatGrace(limit);
}

const PLAN_NAMES: Record<Plan, string> = { BASIC: 'Basic', PRO: 'Pro', PRO_PLUS: 'Pro+', PRO_MAX: 'Pro Max' };

export function planName(plan: Plan): string {
  return PLAN_NAMES[plan];
}

export function seatLimitMessage(used: number, adding: number, plan: Plan): string {
  const limit = seatLimit(plan) ?? 0;
  const left = Math.max(0, limit + seatGrace(limit) - used);
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
  const room = left ? `you can add ${people(left)} more` : 'you can’t add anyone else';
  return `Your ${planName(plan)} plan includes ${limit} employees. You have ${used} active, so ${room} — not ${adding}. Upgrade your plan on the Upgrade page to add more people. Everyone already in Monja keeps their access.`;
}
