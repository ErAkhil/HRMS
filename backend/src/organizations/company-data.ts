import type { Prisma } from '@prisma/client';

/**
 * Models that hold an `orgId` without a link to Organization, so the database doesn't delete them with the company.
 * Tasks and meetings come before people, because their links to employees block the delete.
 */
export const UNLINKED_MODELS = [
  'videoCall', 'meeting', 'task', 'project', 'course', 'jobPosting', 'channel', 'directConversation', 'aiConversation', 'activityLog',
] as const;

/** Removes a company and everything it owns. */
export async function deleteCompany(tx: Prisma.TransactionClient, orgId: string) {
  const where = { orgId };
  // A review also blocks deleting its reviewer.
  await tx.performanceReview.deleteMany({ where: { reviewee: where } });
  await tx.videoCall.deleteMany({ where });
  await tx.meeting.deleteMany({ where });
  await tx.task.deleteMany({ where });
  await tx.project.deleteMany({ where });
  await tx.course.deleteMany({ where });
  await tx.jobPosting.deleteMany({ where });
  await tx.channel.deleteMany({ where });
  await tx.directConversation.deleteMany({ where });
  await tx.aiConversation.deleteMany({ where });
  await tx.activityLog.deleteMany({ where });
  await tx.organization.delete({ where: { id: orgId } });
}
