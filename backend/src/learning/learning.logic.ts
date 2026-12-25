/**
 * What saving a progress figure does to an enrolment. Completion is recorded once and kept: saving 100 again
 * leaves the date alone, and progress can't go back below 100 afterwards, so the company's completion rate and
 * the certificate date don't change because of a retry or an old tab.
 */
export function progressChange(
  current: { progress: number; completedAt: Date | null },
  next: number,
  now = new Date(),
): { error: string } | { data: { progress: number; completedAt?: Date } } | { unchanged: true } {
  if (current.completedAt) {
    return next >= 100 ? { unchanged: true } : { error: 'This course is already completed, so its progress can no longer go down' };
  }
  if (next >= 100) return { data: { progress: 100, completedAt: now } };
  return { data: { progress: next } };
}

export const COURSE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'] as const;
