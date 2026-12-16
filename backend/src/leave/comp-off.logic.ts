import type { DayKey } from './leave-dates';

export type CompOffCredit = { date: DayKey; days: number; expiresOn: DayKey | null };
export type CompOffUse = { startDate: DayKey; days: number };

/**
 * Matches leave to credits oldest request first. A credit can pay for leave only on or after the day it was
 * earned and on or before it expires; among usable credits the soonest to expire is spent first.
 * `unmatched` is leave no credit could pay for; `remaining` is unspent credit still valid on `today`.
 */
export function matchCompOffs(credits: CompOffCredit[], uses: CompOffUse[], today: DayKey) {
  const left = credits
    .map((c) => ({ ...c, left: c.days }))
    .sort((a, b) => (a.expiresOn ?? '9999-12-31').localeCompare(b.expiresOn ?? '9999-12-31') || a.date.localeCompare(b.date));
  let unmatched = 0;
  for (const use of [...uses].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    let need = use.days;
    for (const c of left) {
      if (need <= 0) break;
      if (c.left <= 0 || c.date > use.startDate || (c.expiresOn !== null && c.expiresOn < use.startDate)) continue;
      const take = Math.min(c.left, need);
      c.left -= take;
      need -= take;
    }
    unmatched += need;
  }
  const valid = left.filter((c) => c.expiresOn === null || c.expiresOn >= today).reduce((s, c) => s + c.left, 0);
  return { unmatched: round1(unmatched), remaining: round1(Math.max(0, valid - unmatched)) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
