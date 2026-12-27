"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  createAiConversation,
  appendAiMessages,
  listAiConversations,
} from "@/lib/actions/ai-conversations";
import type { AiConversationSummary, AiPlanInfo } from "@/lib/actions/ai-conversations";
import {
  REQUEST_HISTORY_LIMIT,
  ReplyError,
  getConversationTitle,
  getProcessingStatus,
  streamReply,
  type HistoryEntry,
  type Message,
} from "./ai-chat-logic";

/** The chat thread, its streaming reply and the saved conversation list. */
export function useAiChat(context: string, planInfo: AiPlanInfo, initialConversations: AiConversationSummary[]) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);
  const [showProcessingLine, setShowProcessingLine] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AiConversationSummary[]>(initialConversations);
  const abortRef = useRef<AbortController | null>(null);
  const historyEnabled = planInfo.historyEnabled;
  const maxMessages = planInfo.maxMessagesPerThread;

  // Re-fetch on mount in case SSR fetch silently failed (e.g. token expired mid-render)
  useEffect(() => {
    if (!historyEnabled) return;
    listAiConversations()
      .then((list) => { if (list.length > 0) setConversations(list); })
      .catch(() => null);
  }, [historyEnabled]);

  const bumpConversationCount = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, _count: { messages: c._count.messages + 1 }, updatedAt: new Date().toISOString() }
          : c
      )
    );
  }, []);

  const setAssistantContent = useCallback((aiMsgId: string, content: string) => {
    setMessages((prev) => prev.map((m) => (m.id === aiMsgId ? { ...m, content } : m)));
  }, []);

  const buildRequestHistory = useCallback(
    (msg: string): HistoryEntry[] => {
      const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: msg };
      return [...messages, userMsg].slice(-REQUEST_HISTORY_LIMIT).map((m) => ({
        role: m.role,
        content: m.content,
      }));
    },
    [messages]
  );

  const ensureConversation = useCallback(
    async (msg: string, currentConvId: string | null): Promise<string | null> => {
      if (!historyEnabled || currentConvId) {
        return currentConvId;
      }

      let conv: AiConversationSummary | null = null;
      try {
        conv = await createAiConversation(getConversationTitle(msg));
      } catch {
        return null;
      }

      if (conv === null) {
        return null;
      }

      setActiveConvId(conv.id);
      setConversations((prev) => [{ ...conv, _count: { messages: 1 } }, ...prev]);
      router.refresh();
      return conv.id;
    },
    [historyEnabled, router]
  );

  const persistMessage = useCallback(
    async (conversationId: string | null, role: "user" | "assistant", content: string) => {
      const canPersist = Boolean(conversationId && historyEnabled && content);
      if (!canPersist || !conversationId) {
        return;
      }

      try {
        await appendAiMessages(conversationId, [{ role, content }]);
      } catch {
        return;
      }

      bumpConversationCount(conversationId);
    },
    [historyEnabled, bumpConversationCount]
  );

  const send = useCallback(async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || isStreaming) return;

    setShowWelcome(false);
    setInput("");

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: msg };
    const aiMsgId = crypto.randomUUID();
    const aiMsg: Message = { id: aiMsgId, role: "assistant", content: "" };

    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setIsStreaming(true);
    setProcessingStatus(getProcessingStatus(msg));
    setShowProcessingLine(true);

    if (messages.length + 2 > maxMessages) {
      setAssistantContent(aiMsgId, `Thread message limit reached (${maxMessages} messages). Start a new conversation to continue.`);
      setIsStreaming(false);
      return;
    }

    const history = buildRequestHistory(msg);
    const conversationPromise = ensureConversation(msg, activeConvId);
    abortRef.current = new AbortController();
    const assistantPromise = streamReply(
      history,
      context,
      abortRef.current.signal,
      (content) => setAssistantContent(aiMsgId, content),
      () => setShowProcessingLine(false),
    );

    try {
      const currentConvId = await conversationPromise;
      const userPersistPromise = persistMessage(currentConvId, "user", msg);
      const assistantContent = await assistantPromise;
      await Promise.all([
        userPersistPromise,
        persistMessage(currentConvId, "assistant", assistantContent),
      ]);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setAssistantContent(aiMsgId, err instanceof ReplyError ? err.message : "Sorry, I ran into an error. Please try again.");
      }
    } finally {
      setIsStreaming(false);
      setShowProcessingLine(false);
    }
  }, [
    input,
    isStreaming,
    messages.length,
    maxMessages,
    activeConvId,
    context,
    buildRequestHistory,
    ensureConversation,
    persistMessage,
    setAssistantContent,
  ]);

  const startNew = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setShowWelcome(true);
    setActiveConvId(null);
    setIsStreaming(false);
  }, []);

  /** Shows a saved conversation loaded from the server. */
  const openConversation = useCallback((id: string, loaded: Message[]) => {
    setMessages(loaded);
    setShowWelcome(false);
    setActiveConvId(id);
  }, []);

  const removeConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return {
    messages,
    input,
    setInput,
    isStreaming,
    showWelcome,
    showProcessingLine,
    processingStatus,
    activeConvId,
    conversations,
    maxMessages,
    send,
    startNew,
    openConversation,
    removeConversation,
  };
}
