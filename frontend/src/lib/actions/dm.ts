"use server";

import { requireAuth } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import { actionFailure } from "./utils";

export type DmConversation = {
  id: string;
  otherUserId: string;
  otherUserName: string;
  otherUserAvatar: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  /** False once they left: the chat stays readable but takes no new messages. */
  otherUserActive: boolean;
};

export type DmMessage = {
  id: string;
  content: string;
  senderId: string;
  senderName: string;
  senderAvatar: string | null;
  isMe: boolean;
  createdAt: string;
  readBy: Array<{
    userId: string;
    name: string;
    avatar: string | null;
    readAt: string;
  }>;
};

export type DmUser = {
  userId: string;
  name: string;
  avatar: string | null;
  jobTitle: string | null;
};

export async function getDmUsers(): Promise<DmUser[]> {
  await requireAuth();
  return api.get<DmUser[]>("/dm/users");
}

export async function getDmConversations(): Promise<DmConversation[]> {
  await requireAuth();
  return api.get<DmConversation[]>("/dm/conversations");
}

export async function getOrCreateConversation(targetUserId: string): Promise<{ id: string }> {
  await requireAuth();
  return api.post<{ id: string }>("/dm/conversations", { targetUserId });
}

/** The newest messages, or with `before` the page of messages older than that one. */
export async function getDmMessages(conversationId: string, before?: string): Promise<DmMessage[]> {
  await requireAuth();
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return api.get<DmMessage[]>(`/dm/conversations/${encodeURIComponent(conversationId)}/messages${query}`);
}

export async function sendDmMessage(
  conversationId: string,
  content: string,
): Promise<{ ok: true; message: DmMessage } | { ok: false; error: string }> {
  await requireAuth();
  const trimmed = content.trim();
  if (!trimmed) return { ok: false, error: "Message cannot be empty" };
  let message: DmMessage;
  try {
    message = await api.post<DmMessage>("/dm/messages", { conversationId, content: trimmed });
  } catch (err) {
    return actionFailure(err, "Failed to send");
  }
  revalidatePath("/collaboration/messages");
  return { ok: true, message };
}

export async function markDmRead(conversationId: string): Promise<void> {
  await requireAuth();
  await api.patch<unknown>(`/dm/conversations/${conversationId}/read`);
}
