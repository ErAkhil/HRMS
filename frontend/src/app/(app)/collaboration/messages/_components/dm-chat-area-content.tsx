import type { Dispatch, RefObject, SetStateAction } from "react";
import type { ChannelItem } from "@/lib/actions/messages";
import type { DmConversation } from "@/lib/actions/dm";
import { EmojiPicker } from "./emoji-picker";
import type { AnyMessage, SenderPopup } from "./dm-message-bubble";
import { ChatHeader } from "./dm-chat-header";
import { MessagesPane } from "./messages-pane";

export interface DmChatAreaContentProps {
  mode: "channel" | "dm";
  channel: ChannelItem | null;
  conversation: DmConversation | null;
  messages: AnyMessage[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onShowMembers: () => void;
  senderPop: SenderPopup | null;
  setSenderPop: Dispatch<SetStateAction<SenderPopup | null>>;
  bottomRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  input: string;
  onInputChange: (v: string) => void;
  onCall: (type: "audio" | "video") => void;
  onEmoji: (emoji: string) => void;
  onSend: () => void;
  onStartDm?: (userId: string, name: string) => void;
  onCallUser?: (userId: string, name: string, type: "audio" | "video") => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

interface ComposerProps {
  inputRef: RefObject<HTMLInputElement | null>;
  placeholder: string;
  input: string;
  onInputChange: (v: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onEmoji: (emoji: string) => void;
  onSend: () => void;
}

function getComposerPlaceholder(mode: "channel" | "dm", channelName?: string, conversationName?: string) {
  if (mode === "dm") return `Message ${conversationName ?? ""}…`;
  return `Message #${channelName ?? ""}…`;
}

function Composer({
  inputRef,
  placeholder,
  input,
  onInputChange,
  onKeyDown,
  onEmoji,
  onSend,
}: Readonly<ComposerProps>) {
  return (
    <div className="border-t border-gray-3 bg-white p-4 dark:border-dark-3 dark:bg-dark-2">
      <div className="overflow-hidden rounded-xl border border-gray-3 dark:border-dark-3">
        <div className="flex items-center gap-3 px-4 py-3">
          <input
            ref={inputRef}
            type="text"
            placeholder={placeholder}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={onKeyDown}
            className="flex-1 bg-transparent text-sm text-dark outline-none placeholder-dark-5 dark:text-white dark:placeholder-dark-6"
          />
          <div className="flex items-center gap-1">
            <EmojiPicker onPick={onEmoji} />
            <button
              onClick={onSend}
              disabled={!input.trim()}
              className={`ml-1 flex size-8 items-center justify-center rounded-lg transition-colors ${input.trim() ? "bg-primary-600 text-white hover:bg-primary-700" : "bg-gray-3 text-dark-5 dark:bg-dark-3 dark:text-dark-6"}`}
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="none">
                <path d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DmChatAreaContent({
  mode,
  channel,
  conversation,
  messages,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onShowMembers,
  senderPop,
  setSenderPop,
  bottomRef,
  inputRef,
  input,
  onInputChange,
  onCall,
  onEmoji,
  onSend,
  onStartDm,
  onCallUser,
  onKeyDown,
}: Readonly<DmChatAreaContentProps>) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <ChatHeader mode={mode} channel={channel} conversation={conversation} onShowMembers={onShowMembers} onCall={onCall} />
      <MessagesPane
        mode={mode}
        messages={messages}
        channelName={channel?.name}
        conversationName={conversation?.otherUserName}
        hasOlder={hasOlder}
        loadingOlder={loadingOlder}
        onLoadOlder={onLoadOlder}
        senderPop={senderPop}
        setSenderPop={setSenderPop}
        onStartDm={onStartDm}
        onCallUser={onCallUser}
        bottomRef={bottomRef}
      />
      {mode === "dm" && conversation?.otherUserActive === false ? (
        <p className="border-t border-gray-3 bg-white p-4 text-center text-sm text-dark-5 dark:border-dark-3 dark:bg-dark-2 dark:text-dark-6">
          {conversation.otherUserName} is no longer active. You can read this chat, but not send new messages.
        </p>
      ) : (
      <Composer
        inputRef={inputRef}
        placeholder={getComposerPlaceholder(mode, channel?.name, conversation?.otherUserName)}
        input={input}
        onInputChange={onInputChange}
        onKeyDown={onKeyDown}
        onEmoji={onEmoji}
        onSend={onSend}
      />
      )}
    </div>
  );
}
