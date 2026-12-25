import { eachDay, type DayKey } from '../leave/leave-dates';

export type HeatmapPerson = { id: string; from: DayKey; to: DayKey | null };

/**
 * Share of the people employed on each day who worked that day. Numerator and denominator come from the same
 * people, so a leaver's past days count for them and a newcomer's days before they joined don't drag the rate down.
 */
export function heatmapDays(first: DayKey, last: DayKey, people: HeatmapPerson[], worked: { employeeId: string; day: DayKey }[]) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const employed = (p: HeatmapPerson | undefined, day: DayKey) => !!p && day >= p.from && (p.to === null || day <= p.to);
  const workedOn = new Map<DayKey, Set<string>>();
  for (const w of worked) {
    if (!employed(byId.get(w.employeeId), w.day)) continue;
    if (!workedOn.has(w.day)) workedOn.set(w.day, new Set());
    workedOn.get(w.day)!.add(w.employeeId);
  }
  return [...eachDay(first, last)].map((day) => {
    const total = people.filter((p) => employed(p, day)).length;
    const present = workedOn.get(day)?.size ?? 0;
    return { day: Number(day.slice(8, 10)), pct: total ? Math.round((present / total) * 100) : 0 };
  });
}
