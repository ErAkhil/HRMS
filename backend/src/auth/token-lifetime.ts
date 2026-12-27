const UNITS: Record<string, number> = { s: 1, m: 60, h: 3_600, d: 86_400 };

/** Seconds in a JWT lifetime setting such as "15m", "1h" or "900" (plain numbers are seconds, as jsonwebtoken reads them). */
export function lifetimeSeconds(setting: string | undefined, fallback: number): number {
  const match = /^\s*(\d+)\s*([smhd]?)\s*$/i.exec(setting ?? '');
  if (!match) return fallback;
  const seconds = Number(match[1]) * UNITS[(match[2] || 's').toLowerCase()];
  return seconds > 0 ? seconds : fallback;
}
