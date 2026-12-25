import type { Prisma, UserRole } from '@prisma/client';

export const ANNOUNCEMENT_MANAGERS: UserRole[] = ['SUPER_ADMIN', 'HR_ADMIN'];

export const managesAnnouncements = (role: UserRole) => ANNOUNCEMENT_MANAGERS.includes(role);

type Reader = { orgId: string; departmentId: string | null };

/** Announcements meant for this reader and still live: the whole company, or their own department. */
export function visibleTo(reader: Reader, now: Date): Prisma.AnnouncementWhereInput {
  return {
    orgId: reader.orgId,
    OR: [{ departmentId: null }, ...(reader.departmentId ? [{ departmentId: reader.departmentId }] : [])],
    AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
  };
}

type Target = { orgId: string; departmentId: string | null; expiresAt: Date | null };

export function isInAudience(target: Target, reader: Reader) {
  return target.orgId === reader.orgId && (target.departmentId === null || target.departmentId === reader.departmentId);
}

export const isExpired = (target: Pick<Target, 'expiresAt'>, now: Date) => target.expiresAt !== null && target.expiresAt <= now;

/** The people who should read it today: active employees of the company, or of its department. */
export function audienceOf(target: Pick<Target, 'orgId' | 'departmentId'>): Prisma.EmployeeWhereInput {
  return { orgId: target.orgId, isActive: true, ...(target.departmentId && { departmentId: target.departmentId }) };
}

/** Pinned first, then newest; id last so pages never repeat or skip rows. */
export const FEED_ORDER: Prisma.AnnouncementOrderByWithRelationInput[] = [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }];

type Version = { title: string; body: string; requiresAck: boolean };

/**
 * Earlier confirmations stop counting when people would now be confirming something else: the title or text changed,
 * or confirmation was switched back on (it may have been edited while off). Pinning or expiry changes keep them.
 */
export function resetsAcks(before: Version, after: Version) {
  if (!after.requiresAck) return false;
  return !before.requiresAck || before.title !== after.title || before.body !== after.body;
}

/** A new expiry must lie ahead; keeping the stored one, even a past one, lets HR fix a typo in an expired post. */
export function expiryRefusal(stored: Date | null, wanted: Date | null, now: Date) {
  if (!wanted || (stored && stored.getTime() === wanted.getTime())) return null;
  return wanted <= now ? 'The expiry date must be in the future' : null;
}
