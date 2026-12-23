import type { SurveyKind } from '@prisma/client';

/** Below this many answers, results could point at the people who gave them. */
export const ANONYMITY_THRESHOLD = 3;
export const NOT_ENOUGH_RESPONSES = 'Not enough responses yet to keep answers anonymous';

export const MAX_SURVEY_DAYS = 60;
export const COMMENT_MAX = 500;

const DAY_MS = 86_400_000;

export const enoughResponses = (count: number) => count >= ANONYMITY_THRESHOLD;

export function scoreRange(kind: SurveyKind) {
  return kind === 'ENPS' ? { min: 0, max: 10 } : { min: 1, max: 5 };
}

export function isValidScore(kind: SurveyKind, score: number) {
  const { min, max } = scoreRange(kind);
  return Number.isInteger(score) && score >= min && score <= max;
}

/** Why a closing time can't be used, or null when it can. */
export function closesAtProblem(closesAt: Date, now: Date): string | null {
  if (Number.isNaN(closesAt.getTime())) return 'Enter a valid closing date';
  if (closesAt <= now) return 'The closing date must be in the future';
  if (closesAt.getTime() - now.getTime() > MAX_SURVEY_DAYS * DAY_MS) return `A survey can stay open for at most ${MAX_SURVEY_DAYS} days`;
  return null;
}

export type ScoreCount = { score: number; count: number };

const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

/** % promoters (9–10) minus % detractors (0–6), from -100 to 100. */
export function enps(distribution: readonly ScoreCount[]) {
  const total = distribution.reduce((sum, d) => sum + d.count, 0);
  if (!total) return 0;
  const promoters = distribution.filter((d) => d.score >= 9).reduce((sum, d) => sum + d.count, 0);
  const detractors = distribution.filter((d) => d.score <= 6).reduce((sum, d) => sum + d.count, 0);
  // `|| 0` turns a rounded -0 into 0.
  return Math.round(percent(promoters, total) - percent(detractors, total)) || 0;
}

/** Every score in the kind's range, with 0 for scores nobody gave, so a chart has no gaps. */
export function fullDistribution(kind: SurveyKind, counts: readonly ScoreCount[]): ScoreCount[] {
  const { min, max } = scoreRange(kind);
  const byScore = new Map(counts.map((c) => [c.score, c.count]));
  return Array.from({ length: max - min + 1 }, (_, i) => ({ score: min + i, count: byScore.get(min + i) ?? 0 }));
}

export const participationRate = (participants: number, activeEmployees: number) =>
  activeEmployees ? Math.round(percent(Math.min(participants, activeEmployees), activeEmployees)) : 0;

export const roundAverage = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);
