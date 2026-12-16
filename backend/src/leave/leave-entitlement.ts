import type { EffectivePolicy } from './leave-policy.defaults';

export type Entitlement = {
  /** Allowance for the whole year (after proration). */
  full: number;
  /** Credited so far; equals full except under monthly accrual. */
  earned: number;
  nextCredit: { date: string; amount: number } | null;
};

const roundHalf = (n: number) => Math.round(n * 2) / 2;
const floorHalf = (n: number) => Math.floor(n * 2) / 2;

type Context = {
  year: number;
  hireDate: string; // YYYY-MM-DD
  today: string; // YYYY-MM-DD, org time zone
  /** Proration, accrual and carry-forward are PRO features; below that every year is the flat allowance. */
  advanced: boolean;
};

export function entitlementFor(policy: Pick<EffectivePolicy, 'allowance' | 'accrual' | 'prorate'>, ctx: Context): Entitlement {
  const hireYear = Number(ctx.hireDate.slice(0, 4));
  const hireMonth = Number(ctx.hireDate.slice(5, 7));
  const hireDay = Number(ctx.hireDate.slice(8, 10));
  const base = policy.allowance;

  if (hireYear > ctx.year) return { full: 0, earned: 0, nextCredit: null };
  if (!ctx.advanced) return { full: base, earned: base, nextCredit: null };

  if (policy.accrual === 'YEARLY') {
    const full = policy.prorate && hireYear === ctx.year ? roundHalf((base * (12 - (hireMonth - 1))) / 12) : base;
    return { full, earned: full, nextCredit: null };
  }

  // Monthly: credited on the 1st of each month; joiners after the 15th start accruing the following month.
  const firstMonth = hireYear === ctx.year ? (hireDay <= 15 ? hireMonth : hireMonth + 1) : 1;
  const thisYear = Number(ctx.today.slice(0, 4));
  const lastMonth = ctx.year < thisYear ? 12 : ctx.year > thisYear ? 0 : Number(ctx.today.slice(5, 7));
  const months = (until: number) => Math.max(0, until - firstMonth + 1);

  const full = floorHalf((base * months(12)) / 12);
  const earned = floorHalf((base * months(lastMonth)) / 12);
  let nextCredit: Entitlement['nextCredit'] = null;
  if (ctx.year === thisYear && lastMonth < 12 && earned < full) {
    const nextMonth = Math.max(lastMonth + 1, firstMonth);
    nextCredit = {
      date: `${ctx.year}-${String(nextMonth).padStart(2, '0')}-01`,
      amount: floorHalf((base * months(nextMonth)) / 12) - earned,
    };
  }
  return { full, earned, nextCredit };
}

/** Unused allowance of the previous year that rolls over, capped; never compounds across years. */
export function carryForward(cap: number, previousFull: number, previousUsedOrPending: number) {
  if (cap <= 0) return 0;
  return Math.min(cap, Math.max(0, previousFull - previousUsedOrPending));
}
