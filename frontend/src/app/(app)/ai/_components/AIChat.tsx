"use client";

import { useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { ConfirmationDialog } from "@/components/common/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction, LOAD_FAILED } from "@/lib/run-action";
import { deleteAiConversation, getAiConversation } from "@/lib/actions/ai-conversations";
import type { AiConversationSummary, AiPlanInfo } from "@/lib/actions/ai-conversations";
import { getHistoryLimitLabel } from "./ai-chat-logic";
import { useAiChat } from "./use-ai-chat";
import { AiChatSidebar } from "./ai-chat-sidebar";
import { AiMessageThread, AiWelcome } from "./ai-chat-thread";
import { AiChatInput } from "./ai-chat-input";

interface Props {
  context: string;
  userName: string;
  planInfo: AiPlanInfo;
  initialConversations: AiConversationSummary[];
}

export function AIChat({ context, userName, planInfo, initialConversations }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast(4000);
  const chat = useAiChat(context, planInfo, initialConversations);
  const { messages, activeConvId, conversations, maxMessages, showWelcome } = chat;
  const [deleteConfirm, setDeleteConfirm] = useState<{ convId: string; convTitle: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [loadingConv, setLoadingConv] = useState<string | null>(null);

  async function loadConversation(id: string) {
    if (loadingConv || id === activeConvId) return;
    setLoadingConv(id);
    const outcome = await runAction(() => getAiConversation(id), LOAD_FAILED);
    setLoadingConv(null);
    if (!outcome.ok) {
      setToast(outcome.message);
      return;
    }
    chat.openConversation(id, outcome.data.messages.map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      content: m.content,
    })));
  }

  function handleDelete(e: MouseEvent, id: string) {
    e.stopPropagation();
    const conv = conversations.find((c) => c.id === id);
    if (conv) {
      setDeleteConfirm({ convId: id, convTitle: conv.title });
    }
  }

  async function confirmDelete() {
    if (!deleteConfirm) return;
    setIsDeleting(true);
    const outcome = await runAction(() => deleteAiConversation(deleteConfirm.convId), "Couldn't delete the conversation. Check your connection and try again.");
    setIsDeleting(false);
    setDeleteConfirm(null);
    // Only drop it from the list once it is really gone.
    if (!outcome.ok) {
      setToast(outcome.message);
      return;
    }
    chat.removeConversation(deleteConfirm.convId);
    if (activeConvId === deleteConfirm.convId) chat.startNew();
    router.refresh();
  }

  return (
    <div className="flex h-[calc(100vh-160px)] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg dark:border-dark-3 dark:bg-[#0f1117]">
      <AiChatSidebar
        hasHistory={planInfo.historyEnabled}
        historyLimitLabel={getHistoryLimitLabel(planInfo, conversations.length)}
        conversations={conversations}
        activeConvId={activeConvId}
        loadingConv={loadingConv}
        onNew={chat.startNew}
        onOpen={loadConversation}
        onDelete={handleDelete}
      />

      <div className="flex flex-1 flex-col overflow-hidden bg-white dark:bg-[#0f1117]">
        <div className="flex shrink-0 items-center justify-between border-b border-gray-100 bg-white/90 px-6 py-3 backdrop-blur dark:border-dark-3 dark:bg-[#0f1117]/90">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-[13px] font-medium text-emerald-600 dark:text-emerald-400">Online</span>
          </div>
          {!showWelcome && (
            <span className={`text-xs font-medium tabular-nums ${
              messages.length >= maxMessages * 0.9 ? "text-rose-500" : "text-dark-5 dark:text-dark-6"
            }`}>
              {messages.length}/{maxMessages} messages
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {showWelcome
            ? <AiWelcome userName={userName} onSuggestion={(text) => chat.send(text)} />
            : <AiMessageThread messages={messages} />}
        </div>

        <AiChatInput
          input={chat.input}
          setInput={chat.setInput}
          isStreaming={chat.isStreaming}
          showProcessingLine={chat.showProcessingLine}
          processingStatus={chat.processingStatus}
          onSend={() => chat.send()}
        />
      </div>

      <ConfirmationDialog
        isOpen={deleteConfirm !== null}
        title="Delete conversation"
        description={deleteConfirm ? `Are you sure you want to delete "${deleteConfirm.convTitle}"? This action cannot be undone.` : undefined}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        onConfirm={confirmDelete}
        onCancel={() => setDeleteConfirm(null)}
        isLoading={isDeleting}
      />
      <Toast message={toast} />
    </div>
  );
}
