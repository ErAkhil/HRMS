import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Direct conversations this user takes part in. */
export function ownConversations(user: Pick<JwtPayload, 'sub' | 'orgId'>): Prisma.DirectConversationWhereInput {
  return { orgId: user.orgId, OR: [{ user1Id: user.sub }, { user2Id: user.sub }] };
}

/** The one conversation between these two people, whichever of them is stored first. */
export function conversationBetween(orgId: string, a: string, b: string): Prisma.DirectConversationWhereInput {
  return { orgId, OR: [{ user1Id: a, user2Id: b }, { user1Id: b, user2Id: a }] };
}

/** Someone who can still receive messages: an active employee with an active account in this company. */
export function activeColleague(orgId: string, userId: string): Prisma.EmployeeWhereInput {
  return { userId, orgId, isActive: true, user: { isActive: true } };
}
