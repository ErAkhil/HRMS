"use server";

import { requireAuth } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/lib/api-client";
import { actionFailure } from "./utils";

export type ChannelItem = {
  id: string;
  name: string;
  isPrivate: boolean;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unread: number;
  /** Member of the channel; reading a public channel doesn't make anyone one. */
  joined: boolean;
};

export type ChannelMessage = {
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

export type ChannelMember = {
  userId: string;
  name: string;
  avatar: string | null;
  title: string | null;
};

export async function getChannels(): Promise<ChannelItem[]> {
  await requireAuth();
  return api.get<ChannelItem[]>("/collaboration/channels");
}

/** The newest messages, or with `before` the page of messages older than that one. */
export async function getChannelMessages(channelId: string, before?: string): Promise<ChannelMessage[]> {
  await requireAuth();
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return api.get<ChannelMessage[]>(`/collaboration/channels/${encodeURIComponent(channelId)}/messages${query}`);
}

export async function getChannelMembers(channelId: string): Promise<ChannelMember[]> {
  await requireAuth();
  return api.get<ChannelMember[]>(`/collaboration/channels/${encodeURIComponent(channelId)}/participants`);
}

export async function addChannelMember(channelId: string, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAuth();
  try {
    await api.post<unknown>(`/collaboration/channels/${encodeURIComponent(channelId)}/participants`, { userId });
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not add this person" };
  }
  return { ok: true };
}

export async function sendMessage(
  channelId: string,
  content: string,
): Promise<{ ok: true; message: { id: string; content: string; createdAt: string } } | { ok: false; error: string }> {
  await requireAuth();

  const trimmed = content.trim();
  if (!trimmed) return { ok: false, error: "Message cannot be empty" };

  let message: { id: string; content: string; createdAt: string };
  try {
    message = await api.post<typeof message>("/collaboration/messages", { channelId, content: trimmed });
  } catch (err) {
    return actionFailure(err, "Failed to send");
  }
  revalidatePath("/collaboration/messages");
  return { ok: true, message };
}

type Done = { ok: true } | { ok: false; error: string };

export async function joinChannel(channelId: string): Promise<Done> {
  await requireAuth();
  try {
    await api.post<unknown>(`/collaboration/channels/${encodeURIComponent(channelId)}/join`);
  } catch (err) {
    return actionFailure(err, "Could not join the channel");
  }
  revalidatePath("/collaboration/messages");
  return { ok: true };
}

export async function leaveChannel(channelId: string): Promise<Done> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/collaboration/channels/${encodeURIComponent(channelId)}/participants/me`);
  } catch (err) {
    return actionFailure(err, "Could not leave the channel");
  }
  revalidatePath("/collaboration");
  revalidatePath("/collaboration/messages");
  return { ok: true };
}

/** Only your own messages; they are removed for everyone. */
export async function deleteChannelMessage(messageId: string): Promise<Done> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/collaboration/messages/${encodeURIComponent(messageId)}`);
  } catch (err) {
    return actionFailure(err, "Could not delete the message");
  }
  return { ok: true };
}

export async function markChannelRead(channelId: string) {
  await requireAuth();
  await api.post<unknown>(`/collaboration/channels/${channelId}/read`);
}
