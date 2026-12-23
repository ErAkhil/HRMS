import type { ReviewStatus } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

type ReviewParties = { revieweeId: string; reviewerId: string };

/** The assigned reviewer or HR of the same company, but never the person being reviewed. */
export function mayScoreReview(review: ReviewParties, user: JwtPayload): boolean {
  if (user.employeeId === review.revieweeId) return false;
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return true;
  return !!user.employeeId && user.employeeId === review.reviewerId;
}

export function canScoreReview(review: ReviewParties & { status: ReviewStatus }, user: JwtPayload): boolean {
  return review.status !== 'COMPLETED' && mayScoreReview(review, user);
}

/** Until a review is scored, its comments field holds the notes the employee left for the reviewer. */
export function mergeComments(employeeNotes: string | null, reviewerComments: string | undefined): string | null {
  const notes = employeeNotes?.trim();
  const feedback = reviewerComments?.trim();
  if (!notes) return feedback || null;
  const kept = `Employee's notes:\n${notes}`;
  return feedback ? `${feedback}\n\n${kept}` : kept;
}

/** The reviews of a new cycle that don't exist yet; the caller looked up `existing` for the same period and type. */
export function withoutExisting<T extends { revieweeId: string }>(planned: T[], existing: { revieweeId: string }[]): T[] {
  const have = new Set(existing.map((r) => r.revieweeId));
  return planned.filter((r) => !have.has(r.revieweeId));
}
