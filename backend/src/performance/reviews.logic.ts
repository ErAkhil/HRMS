import type { ReviewStatus } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** The reviewee's current manager, when known; reviews read without it fall back to the stored reviewer. */
type Reviewee = { managerId: string | null; manager?: { isActive: boolean } | null };
type ReviewParties = { revieweeId: string; reviewerId: string; reviewee?: Reviewee };

/**
 * Who scores an open review now. A review follows the person's current active manager, so a manager change or a
 * manager leaving moves it without rewriting rows; without one it stays with whoever it was given to.
 */
export function currentReviewerId(review: ReviewParties): string {
  const r = review.reviewee;
  if (r?.managerId && r.manager?.isActive !== false) return r.managerId;
  return review.reviewerId;
}

/** Selects what currentReviewerId needs from the reviewee. */
export const REVIEWEE_MANAGER = { select: { managerId: true, manager: { select: { isActive: true } } } } as const;

const NO_ACTIVE_MANAGER = { OR: [{ managerId: null }, { manager: { isActive: false } }] };

/**
 * Reviews kept in view for the person they were given to: ones they scored, and open ones still theirs. An open
 * review that moved to a new manager is not, so the old manager no longer reads the employee's notes.
 */
export function reviewsHeldBy(employeeId: string) {
  return { reviewerId: employeeId, OR: [{ status: 'COMPLETED' as const }, { reviewee: NO_ACTIVE_MANAGER }] };
}

/** Open reviews this employee scores now: their current reports', plus ones given to them for people without an active manager. */
export function reviewsToScoreBy(employeeId: string) {
  return {
    OR: [
      { reviewee: { managerId: employeeId, manager: { isActive: true } } },
      { reviewerId: employeeId, reviewee: NO_ACTIVE_MANAGER },
    ],
  };
}

/** The current reviewer or HR of the same company, but never the person being reviewed. */
export function mayScoreReview(review: ReviewParties, user: JwtPayload): boolean {
  if (user.employeeId === review.revieweeId) return false;
  if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') return true;
  return !!user.employeeId && user.employeeId === currentReviewerId(review);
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
