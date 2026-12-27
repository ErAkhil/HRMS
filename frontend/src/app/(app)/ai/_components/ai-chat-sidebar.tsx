"use client";

import type { MouseEvent, ReactNode } from "react";
import { AI_GRADIENT, AI_ICON_PATH } from "../_data/ai-data";
import type { AiConversationSummary } from "@/lib/actions/ai-conversations";

interface Props {
  hasHistory: boolean;
  historyLimitLabel: string | null;
  conversations: AiConversationSummary[];
  activeConvId: string | null;
  loadingConv: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (e: MouseEvent, id: string) => void;
}

function ConversationList({ conversations, activeConvId, loadingConv, onOpen, onDelete }: Readonly<Omit<Props, "hasHistory" | "historyLimitLabel" | "onNew">>) {
  return (
    <ul className="space-y-0.5 pt-0.5">
      {conversations.map((conv) => (
        <li key={conv.id} className="group relative flex items-center gap-1 rounded-xl px-1">
          <button
            type="button"
            onClick={() => onOpen(conv.id)}
            className={`flex-1 min-w-0 rounded-xl px-3 py-2.5 text-left transition-colors ${
              conv.id === activeConvId
                ? "bg-white shadow-sm dark:bg-dark-2"
                : "hover:bg-white/70 dark:hover:bg-dark-2/60"
            }`}
          >
            <p className={`truncate text-[13px] font-medium leading-snug ${
              conv.id === activeConvId ? "text-primary-600" : "text-dark dark:text-white"
            }`}>
              {loadingConv === conv.id ? (
                <span className="text-dark-5">Loading…</span>
              ) : conv.title}
            </p>
            <p className="mt-0.5 text-[11px] text-dark-5 dark:text-dark-6">
              {conv._count.messages} messages
            </p>
          </button>
          <button
            onClick={(e) => onDelete(e, conv.id)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 opacity-0 transition-opacity group-hover:opacity-100 text-gray-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-900/20"
            aria-label="Delete"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

const NO_CONVERSATIONS = (
  <div className="flex flex-col items-center justify-center py-8 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-dark-3">
      <svg className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    </div>
    <p className="text-xs font-medium text-dark-5 dark:text-dark-6">No conversations yet</p>
    <p className="mt-1 text-[11px] text-gray-400">Ask your first question!</p>
  </div>
);

const HISTORY_NEEDS_PRO = (
  <div className="mx-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/40 dark:bg-amber-900/10">
    <p className="text-[12px] font-semibold text-amber-700 dark:text-amber-400">Chat history requires PRO</p>
    <p className="mt-0.5 text-[11px] text-amber-600/80 dark:text-amber-500/80">Upgrade to save and revisit conversations.</p>
    <a href="/upgrade" className="mt-2 block text-[11px] font-semibold text-primary-600 hover:underline dark:text-primary-400">Upgrade now →</a>
  </div>
);

export function AiChatSidebar({ hasHistory, historyLimitLabel, onNew, ...listProps }: Readonly<Props>) {
  let sidebarContent: ReactNode;
  if (hasHistory && listProps.conversations.length > 0) {
    sidebarContent = <ConversationList {...listProps} />;
  } else if (hasHistory) {
    sidebarContent = NO_CONVERSATIONS;
  } else {
    sidebarContent = HISTORY_NEEDS_PRO;
  }

  return (
    <div className="flex w-64 shrink-0 flex-col border-r border-gray-200 bg-gray-50 dark:border-dark-3 dark:bg-[#161b27]">
      {/* Brand header */}
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: AI_GRADIENT }}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={AI_ICON_PATH} />
          </svg>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-none text-dark dark:text-white">Monja AI</p>
          <p className="mt-0.5 text-[10px] text-dark-5 dark:text-dark-6">HR Intelligence</p>
        </div>
        <span className="ml-auto flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 inline-block rounded-full bg-emerald-500" />{"Live"}
        </span>
      </div>

      {/* New chat button */}
      <div className="px-3 pb-3">
        <button
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary-300 bg-white px-3 py-2.5 text-sm font-medium text-primary-600 transition-all hover:border-primary-500 hover:bg-primary-50 dark:border-primary-800 dark:bg-transparent dark:text-primary-400 dark:hover:bg-primary-900/20"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New conversation
        </button>
      </div>

      {/* Conversations list */}
      <div className="flex flex-1 flex-col overflow-hidden px-2 pb-2">
        <div className="flex items-center justify-between px-2 pb-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-dark-5 dark:text-dark-6">Recent</p>
          {historyLimitLabel && (
            <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] text-dark-5 dark:bg-dark-3 dark:text-dark-6">{historyLimitLabel}</span>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {sidebarContent}
        </div>
      </div>
    </div>
  );
}
