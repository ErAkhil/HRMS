import type { PrismaService } from '../prisma/prisma.service';
import { conversationBetween } from '../dm/dm-access';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { isId } from './socket-reach';

export type CallType = 'audio' | 'video';
export const callTypeOf = (value: unknown): CallType => (value === 'video' ? 'video' : 'audio');
/** `answered` comes from the stored call, so a call hung up within its first second still shows as a call, not a missed one. */
/** Who acts on the call; the call sweep acts for its caller, with no session. */
type CallUser = Pick<JwtPayload, 'sub' | 'orgId'>;
type Stamp = { conversationId: unknown; otherId: string; senderId: string; callType: CallType; duration: number; answered: boolean };

export async function findConversation(prisma: PrismaService, id: unknown, user: CallUser, otherId: string) {
  if (!isId(id)) return null;
  return prisma.directConversation.findFirst({
    where: { AND: [conversationBetween(user.orgId, user.sub, otherId), { id }] },
    select: { id: true },
  });
}

const STAMP_START = '{"__call__"';

/** What a list of chats shows for a message; a call is stored as JSON. */
export const messagePreview = (content: string) => (content.startsWith(STAMP_START) ? '📞 Call' : content);

/**
 * Writes the call into the chat of the two people on it and returns the `dm:new` message, or null when the
 * conversation isn't theirs. The caller is always the author, even when declined.
 */
export async function writeCallStamp(prisma: PrismaService, user: CallUser, stamp: Stamp) {
  const { otherId, senderId, callType, duration, answered } = stamp;
  const conversation = await findConversation(prisma, stamp.conversationId, user, otherId);
  if (!conversation) return null;

  const status = answered ? 'ended' : 'missed';
  const message = await prisma.directMessage.create({
    data: {
      conversationId: conversation.id,
      senderId,
      content: JSON.stringify({ __call__: true, callType, status, duration }),
    },
  });
  const emp = await prisma.employee.findFirst({
    where: { userId: senderId, orgId: user.orgId },
    select: { firstName: true, lastName: true, avatarUrl: true },
  });
  return {
    id: message.id,
    conversationId: conversation.id,
    content: message.content,
    senderId,
    senderName: emp ? `${emp.firstName} ${emp.lastName}` : senderId,
    senderAvatar: emp?.avatarUrl ?? null,
    readAt: null,
    createdAt: message.createdAt.toISOString(),
  };
}
