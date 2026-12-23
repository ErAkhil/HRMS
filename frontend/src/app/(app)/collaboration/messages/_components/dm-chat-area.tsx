"use client";

import { useRef, useEffect, useState } from "react";
import type { ChannelItem } from "@/lib/actions/messages";
import type { DmConversation } from "@/lib/actions/dm";
import type { AnyMessage, SenderPopup } from "./dm-message-bubble";
import { DmChatAreaContent } from "./dm-chat-area-content";

interface Props {
  mode: "channel" | "dm";
  channel: ChannelItem | null;
  conversation: DmConversation | null;
  messages: AnyMessage[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onShowMembers: () => void;
  input: string;
  onInputChange: (v: string) => void;
  onSend: () => void;
  onCall: (type: "audio" | "video") => void;
  onEmoji: (emoji: string) => void;
  onStartDm?: (userId: string, name: string) => void;
  onCallUser?: (userId: string, name: string, type: "audio" | "video") => void;
}

function EmptyChatState() {
  return (
    <div className="flex flex-1 items-center justify-center bg-white dark:bg-dark-2">
      <p className="text-sm text-dark-5 dark:text-dark-6">Select a channel or conversation to start messaging.</p>
    </div>
  );
}

function isAreaEmpty(mode: "channel" | "dm", channel: ChannelItem | null, conversation: DmConversation | null): boolean {
  if (mode === "channel") return !channel;
  return !conversation;
}

export function DmChatArea(props: Readonly<Props>) {
  const { mode, channel, conversation, messages, hasOlder, loadingOlder, onLoadOlder, onShowMembers, input, onInputChange, onSend, onCall, onEmoji, onStartDm, onCallUser } = props;

  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [senderPop, setSenderPop] = useState<SenderPopup | null>(null);

  // Keyed on the newest message, so loading older ones doesn't jump to the bottom.
  const newestId = messages.at(-1)?.id;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [newestId]);

  if (isAreaEmpty(mode, channel, conversation)) return <EmptyChatState />;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <DmChatAreaContent
      mode={mode}
      channel={channel}
      conversation={conversation}
      messages={messages}
      hasOlder={hasOlder}
      loadingOlder={loadingOlder}
      onLoadOlder={onLoadOlder}
      onShowMembers={onShowMembers}
      senderPop={senderPop}
      setSenderPop={setSenderPop}
      bottomRef={bottomRef}
      inputRef={inputRef}
      input={input}
      onInputChange={onInputChange}
      onCall={onCall}
      onEmoji={onEmoji}
      onSend={onSend}
      onStartDm={onStartDm}
      onCallUser={onCallUser}
      onKeyDown={handleKeyDown}
    />
  );
}
