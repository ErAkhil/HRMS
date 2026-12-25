import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useOlderMessages } from "./use-older-messages";
import { settleSent, withLiveMessages, withMessage } from "./message-merge";
import { replaceReadReceipt, type ChannelCreatedPayload, type ChannelReadPayload, type DmNewPayload, type DmReadPayload, type MsgNewPayload } from "./chat-events";
import { getChannelMessages, sendMessage, markChannelRead } from "@/lib/actions/messages";
import { getDmUsers, getDmConversations, getDmMessages, sendDmMessage, markDmRead, getOrCreateConversation } from "@/lib/actions/dm";
import type { ChannelMessage } from "@/lib/actions/messages";
import type { DmConversation, DmMessage, DmUser } from "@/lib/actions/dm";

const CHANNEL_PAGE_SIZE = 50;
const DM_PAGE_SIZE = 100;

interface Options {
  conversations: DmConversation[];
  dmUsers: DmUser[];
  initialMessages: ChannelMessage[];
  initialChannelId: string | null;
  onNotice: (message: string) => void;
}

export function useChats({
  conversations: initConvos, dmUsers: initDmUsers, initialMessages, initialChannelId, onNotice: setToast,
}: Options) {
  const router = useRouter();
  const { data: session } = useSession();
  const [mode, setMode] = useState<"channel" | "dm">("channel");
  const [activeChannelId, setActiveChannelId] = useState<string | null>(initialChannelId);
  const [activeDmId, setActiveDmId] = useState<string | null>(null);
  const [channelMessages, setChannelMessages] = useState<ChannelMessage[]>(initialMessages);
  const [dmMessages, setDmMessages] = useState<DmMessage[]>([]);
  const [conversations, setConversations] = useState<DmConversation[]>(initConvos);
  const [allUsers, setAllUsers] = useState<DmUser[]>(initDmUsers);
  const [input, setInput] = useState("");
  const [isPending, startTransition] = useTransition();

  // Set as soon as a chat is picked, so a slow answer for the previous one is not shown in it.
  const openChatRef = useRef<string | null>(initialChannelId);
  const modeRef = useRef(mode);
  // Messages the socket added to the open chat, kept when its first page lands after them.
  const liveIdsRef = useRef(new Set<string>());
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const olderInChannel = useOlderMessages({
    pageSize: CHANNEL_PAGE_SIZE, initialCount: initialMessages.length, openChatRef,
    messages: channelMessages, setMessages: setChannelMessages, fetchBefore: getChannelMessages, onError: setToast,
  });
  const olderInDm = useOlderMessages({
    pageSize: DM_PAGE_SIZE, initialCount: 0, openChatRef,
    messages: dmMessages, setMessages: setDmMessages, fetchBefore: getDmMessages, onError: setToast,
  });
  const older = mode === "channel" ? olderInChannel : olderInDm;

  useEffect(() => {
    if (initDmUsers.length === 0) {
      getDmUsers().then(setAllUsers).catch(() => null);
    }
  }, [initDmUsers.length]);

  const currentUserId = session?.user?.id;
  const currentUserName = (session?.user as { name?: string } | undefined)?.name ?? session?.user?.email ?? "You";

  // ─── Socket handlers ──────────────────────────────────────────────────────────
  const handleMessageNew = useCallback((data: unknown) => {
    const p = data as MsgNewPayload;
    if (p.channelId !== openChatRef.current) return;
    liveIdsRef.current.add(p.id);
    const { id, content, senderId, senderName, senderAvatar, createdAt } = p;
    setChannelMessages((prev) => withMessage(prev, { id, content, senderId, senderName, senderAvatar, isMe: senderId === currentUserId, createdAt, readBy: p.readBy ?? [] }));
    if (p.senderId !== currentUserId) {
      markChannelRead(p.channelId).catch(() => null);
    }
  }, [currentUserId]);

  const handleDmNew = useCallback((data: unknown) => {
    const p = data as DmNewPayload;
    const curDmId = openChatRef.current;
    if (p.conversationId === curDmId) {
      liveIdsRef.current.add(p.id);
      setDmMessages((prev) => withMessage(prev, { ...p, isMe: p.senderId === currentUserId, readBy: p.readBy ?? [] }));
      markDmRead(p.conversationId).catch(() => null);
    }
    const isCallStamp = p.content.startsWith('{"__call__"');
    const sidebarLastMsg = isCallStamp ? "📞 Call" : p.content;
    if (!conversationsRef.current.some((c) => c.id === p.conversationId)) {
      getDmConversations().then(setConversations).catch(() => null);
      return;
    }
    const unread = p.conversationId !== curDmId && p.senderId !== currentUserId;
    setConversations((prev) => {
      const convo = prev.find((c) => c.id === p.conversationId);
      if (!convo) return prev;
      const updated = { ...convo, lastMessage: sidebarLastMsg, lastMessageAt: p.createdAt, unreadCount: unread ? convo.unreadCount + 1 : convo.unreadCount };
      return [updated, ...prev.filter((c) => c.id !== p.conversationId)];
    });
  }, [currentUserId]);

  const handleDmRead = useCallback((data: unknown) => {
    const p = data as DmReadPayload;
    if (p.conversationId === openChatRef.current) {
      const receipt = { userId: p.readById, name: p.readerName, avatar: p.readerAvatar, readAt: p.readAt ?? new Date().toISOString() };
      setDmMessages((prev) => prev.map((m) => m.id === p.lastReadMessageId ? {
        ...m,
        readBy: replaceReadReceipt(m.readBy, receipt),
      } : m));
    }
  }, []);

  const handleChannelRead = useCallback((data: unknown) => {
    const p = data as ChannelReadPayload;
    if (p.channelId !== openChatRef.current) return;
    const receipt = { userId: p.readerId, name: p.readerName, avatar: p.readerAvatar, readAt: p.lastReadAt ?? new Date().toISOString() };
    setChannelMessages((prev) => prev.map((m) => m.id === p.lastReadMessageId ? {
      ...m,
      readBy: replaceReadReceipt(m.readBy, receipt),
    } : m));
  }, []);

  const handleChannelCreated = useCallback((data: unknown) => {
    const p = data as ChannelCreatedPayload;
    router.refresh();
    if (p.isPrivate && currentUserId && p.createdBy !== currentUserId) setToast(`You were added to #${p.name}`);
  }, [router, currentUserId, setToast]);

  const connectedBeforeRef = useRef(false);
  /** Nothing is sent again after a lost connection, so what came in meanwhile has to be fetched. */
  function handleConnect() {
    if (!connectedBeforeRef.current) { connectedBeforeRef.current = true; return; }
    getDmConversations()
      .then((list) => setConversations(list.map((c) => c.id === openChatRef.current ? { ...c, unreadCount: 0 } : c)))
      .catch(() => null);
    const id = openChatRef.current;
    if (!id) return;
    liveIdsRef.current = new Set();
    void (modeRef.current === "channel" ? loadChannel(id, true) : loadDm(id, true));
  }

  // ─── Navigation ───────────────────────────────────────────────────────────────
  async function loadChannel(id: string, keepOnError = false) {
    try {
      const page = await getChannelMessages(id);
      if (openChatRef.current !== id) return;
      setChannelMessages((prev) => withLiveMessages(page, prev, liveIdsRef.current));
      olderInChannel.reset(page.length);
    } catch {
      if (openChatRef.current !== id || keepOnError) return;
      setChannelMessages([]);
      setToast("Could not load the messages. Please try again.");
      return;
    }
    markChannelRead(id).catch(() => null);
  }

  async function loadDm(id: string, keepOnError = false) {
    try {
      const page = await getDmMessages(id);
      if (openChatRef.current !== id) return;
      setDmMessages((prev) => withLiveMessages(page, prev, liveIdsRef.current));
      olderInDm.reset(page.length);
    } catch {
      if (openChatRef.current !== id || keepOnError) return;
      setDmMessages([]);
      setToast("Could not load the messages. Please try again.");
      return;
    }
    markDmRead(id).catch(() => null);
  }

  function startOpening(nextMode: "channel" | "dm", id: string) {
    setMode(nextMode);
    modeRef.current = nextMode;
    openChatRef.current = id;
    liveIdsRef.current = new Set();
  }

  function handleSelectChannel(id: string) {
    startOpening("channel", id);
    setActiveChannelId(id);
    setActiveDmId(null);
    olderInChannel.reset(0);
    startTransition(() => loadChannel(id));
  }

  function handleSelectDm(id: string) {
    startOpening("dm", id);
    setActiveDmId(id);
    setActiveChannelId(null);
    setConversations((prev) => prev.map((c) => c.id === id ? { ...c, unreadCount: 0 } : c));
    olderInDm.reset(0);
    startTransition(() => loadDm(id));
  }

  // Links from notifications, also ones followed while this page is already open.
  const link = useSearchParams();
  const [linkedDmId, linkedChannelId] = [link.get("dm"), link.get("channel")];
  useEffect(() => {
    if (linkedDmId) handleSelectDm(linkedDmId);
    else if (linkedChannelId) handleSelectChannel(linkedChannelId);
  }, [linkedDmId, linkedChannelId]);

  /** Without this, following the same link again after picking another chat would change nothing. */
  function pick(open: (id: string) => void, id: string) {
    if (globalThis.location.search) globalThis.history.replaceState(null, "", globalThis.location.pathname);
    open(id);
  }

  // ─── Open / create a DM conversation ─────────────────────────────────────────
  async function ensureConversation(userId: string, name: string, avatar: string | null = null) {
    const convo = await getOrCreateConversation(userId);
    setConversations((prev) => {
      if (prev.some((c) => c.id === convo.id)) return prev;
      return [{ id: convo.id, otherUserId: userId, otherUserName: name, otherUserAvatar: avatar, lastMessage: null, lastMessageAt: null, unreadCount: 0, otherUserActive: true }, ...prev];
    });
    return convo.id;
  }

  function openDmWith(userId: string, name: string, avatar: string | null = null) {
    startTransition(async () => {
      try {
        pick(handleSelectDm, await ensureConversation(userId, name, avatar));
      } catch { setToast("Failed to open conversation"); }
    });
  }

  // ─── Send ─────────────────────────────────────────────────────────────────────
  function handleSend() {
    if (!input.trim()) return;
    const content = input.trim();
    setInput("");

    if (mode === "channel" && activeChannelId) {
      startTransition(async () => {
        try {
          const result = await sendMessage(activeChannelId, content);
          if (!result.ok) { setToast(result.error); setInput(content); return; }
          if (openChatRef.current === activeChannelId) {
            const { id, createdAt } = result.message;
            liveIdsRef.current.add(id);
            setChannelMessages((prev) => withMessage(prev, { id, content, createdAt, senderId: currentUserId ?? "", senderName: currentUserName, senderAvatar: null, isMe: true, readBy: [] }));
          }
        } catch (err) {
          unstable_rethrow(err);
          setToast("Failed to send");
          setInput(content);
          return;
        }
        markChannelRead(activeChannelId).catch(() => {});
      });
    } else if (mode === "dm" && activeDmId) {
      const optimistic: DmMessage = {
        id: `tmp-${Date.now()}`,
        content,
        senderId: currentUserId ?? "",
        senderName: currentUserName,
        senderAvatar: null,
        isMe: true,
        readBy: [],
        createdAt: new Date().toISOString(),
      };
      setDmMessages((prev) => [...prev, optimistic]);
      const undo = (message: string) => {
        setToast(message);
        setDmMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        setInput(content);
      };
      startTransition(async () => {
        try {
          const result = await sendDmMessage(activeDmId, content);
          if (!result.ok) { undo(result.error); return; }
          const saved = result.message;
          if (openChatRef.current === activeDmId) {
            liveIdsRef.current.add(saved.id);
            setDmMessages((prev) => settleSent(prev, optimistic.id, { ...saved, isMe: true }));
          }
          setConversations((prev) => prev.map((c) => c.id === activeDmId ? { ...c, lastMessage: content, lastMessageAt: saved.createdAt } : c));
        } catch (err) {
          unstable_rethrow(err);
          undo("Failed to send");
        }
      });
    }
  }

  return {
    mode, activeChannelId, activeDmId, conversations, allUsers, older, input, setInput, isPending, startTransition,
    messages: mode === "channel" ? channelMessages : dmMessages,
    selectChannel: (id: string) => pick(handleSelectChannel, id), selectDm: (id: string) => pick(handleSelectDm, id), ensureConversation, openDmWith, send: handleSend,
    socketHandlers: {
      "message:deleted": (data: unknown) => setChannelMessages((prev) => prev.filter((m) => m.id !== (data as { id: string }).id)),
      connect: handleConnect,
      "message:new": handleMessageNew,
      "dm:new": handleDmNew,
      "dm:read": handleDmRead,
      "channel:read": handleChannelRead,
      "channel:created": handleChannelCreated,
    },
  };
}
