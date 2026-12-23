import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Channels this user may see: every public one in their org, and private ones they created or were added to. */
export function visibleChannels(user: Pick<JwtPayload, 'sub' | 'orgId'>): Prisma.ChannelWhereInput {
  return {
    orgId: user.orgId,
    OR: [{ isPrivate: false }, { createdBy: user.sub }, { participants: { some: { userId: user.sub } } }],
  };
}
