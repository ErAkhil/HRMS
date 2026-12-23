type ReadReceipt = { userId: string; name: string; avatar: string | null; readAt: string };
export function replaceReadReceipt(readBy: ReadReceipt[] | undefined, receipt: ReadReceipt) {
  return [...(readBy ?? []).filter((item) => item.userId !== receipt.userId), receipt];
}
export interface MsgNewPayload { id: string; channelId: string; channelName: string; content: string; senderId: string; senderName: string; senderAvatar: string | null; createdAt: string; readBy?: ReadReceipt[]; }
export interface DmNewPayload { id: string; conversationId: string; content: string; senderId: string; senderName: string; senderAvatar: string | null; createdAt: string; readBy?: ReadReceipt[]; }
export interface DmReadPayload { conversationId: string; readById: string; lastReadMessageId: string | null; readAt: string | null; readerName: string; readerAvatar: string | null; }
export interface ChannelReadPayload { channelId: string; lastReadMessageId: string | null; lastReadAt: string | null; readerId: string; readerName: string; readerAvatar: string | null; }
export interface ChannelCreatedPayload { name: string; isPrivate: boolean; createdBy: string; }
