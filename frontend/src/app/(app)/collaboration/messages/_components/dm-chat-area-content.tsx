import { EmojiPicker } from "./emoji-picker";
import { Fragment, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { ChannelItem } from "@/lib/actions/messages";
import type { DmConversation } from "@/lib/actions/dm";
import { MessageBubble, type AnyMessage, type SenderPopup } from "./dm-message-bubble";
import { ChatHeader } from "./dm-chat-header";
import { formatDateSeparator, formatDuration, formatTimestamp, isSameDay, parseCallContent } from "./dm-chat-time-utils";

export interface DmChatAreaContentProps {
  mode: "channel" | "dm";
  channel: ChannelItem | null;
  conversation: DmConversation | null;
  messages: AnyMessage[];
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

interface MessagesPaneProps {
  mode: "channel" | "dm";
  messages: AnyMessage[];
  channelName?: string;
  conversationName?: string;
  senderPop: SenderPopup | null;
  setSenderPop: Dispatch<SetStateAction<SenderPopup | null>>;
  onStartDm?: (userId: string, name: string) => void;
  onCallUser?: (userId: string, name: string, type: "audio" | "video") => void;
  bottomRef: RefObject<HTMLDivElement | null>;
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

interface ChatAreaShellProps {
  mode: "channel" | "dm";
  channelName?: string;
  conversationName?: string;
  messages: AnyMessage[];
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

function getComposerPlaceholder(mode: "channel" | "dm", channelName?: string, conversationName?: string) {
  if (mode === "dm") return `Message ${conversationName ?? ""}…`;
  return `Message #${channelName ?? ""}…`;
}

function getHeaderMeta(mode: "channel" | "dm", channel: ChannelItem | null, conversation: DmConversation | null) {
  if (mode === "dm") {
    return {
      headerName: conversation?.otherUserName,
      headerSub: "Direct message",
      headerAvatar: conversation?.otherUserAvatar ?? null,
    };
  }

  return {
    headerName: channel?.name,
    headerSub: channel?.isPrivate ? "Private channel" : "Public channel",
    headerAvatar: null,
  };
}

function CallStamp({ callType, status, duration, createdAt }: Readonly<{ callType: "audio" | "video"; status: "ended" | "missed"; duration: number; createdAt: string }>) {
  const isMissed = status === "missed";
  const callKind = callType === "video" ? "Video" : "Voice";
  let callState = "";
  if (isMissed) {
    callState = `Missed ${callType === "video" ? "video" : "voice"} call`;
  } else {
    const durationSuffix = duration > 0 ? ` · ${formatDuration(duration)}` : "";
    callState = `${callKind} call${durationSuffix}`;
  }
  return (
    <div className="flex justify-center py-2">
      <div className="flex items-center gap-2.5 rounded-xl border border-gray-3 bg-white px-4 py-2.5 shadow-sm dark:border-dark-3 dark:bg-dark-3">
        <div className={`flex size-8 items-center justify-center rounded-full ${isMissed ? "bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400"}`}>
          {callType === "video" ? (
            <svg className="size-4" viewBox="0 0 24 24" fill="none">
              <path d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg className="size-4" viewBox="0 0 24 24" fill="none">
              <path d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
        <div>
          <p className="text-sm font-medium text-dark dark:text-white">{callState}</p>
          <p className="text-xs text-dark-5 dark:text-dark-6">{formatTimestamp(createdAt)}</p>
        </div>
      </div>
    </div>
  );
}

function MessageTimelineRow({
  mode,
  msg,
  prevMsg,
  senderPop,
  setSenderPop,
  onStartDm,
  onCallUser,
}: Readonly<{
  mode: "channel" | "dm";
  msg: AnyMessage;
  prevMsg?: AnyMessage;
  senderPop: SenderPopup | null;
  setSenderPop: Dispatch<SetStateAction<SenderPopup | null>>;
  onStartDm?: (userId: string, name: string) => void;
  onCallUser?: (userId: string, name: string, type: "audio" | "video") => void;
}>) {
  const showDateSep = !prevMsg || !isSameDay(msg.createdAt, prevMsg.createdAt);
  const callData = mode === "dm" ? parseCallContent(msg.content) : null;

  return (
    <Fragment>
      {showDateSep && (
        <div className="flex items-center gap-3 py-3">
          <div className="flex-1 border-t border-gray-3 dark:border-dark-3" />
          <span className="shrink-0 rounded-full border border-gray-3 bg-white px-3 py-0.5 text-xs font-medium text-dark-5 dark:border-dark-3 dark:bg-dark-2 dark:text-dark-6">
            {formatDateSeparator(msg.createdAt)}
          </span>
          <div className="flex-1 border-t border-gray-3 dark:border-dark-3" />
        </div>
      )}

      {callData ? (
        <CallStamp {...callData} createdAt={msg.createdAt} />
      ) : (
        <MessageBubble
          msg={msg}
          mode={mode}
          senderPop={senderPop}
          setSenderPop={setSenderPop}
          onStartDm={onStartDm}
          onCallUser={onCallUser}
        />
      )}
    </Fragment>
  );
}

function MessagesPane({
  mode,
  messages,
  channelName,
  conversationName,
  senderPop,
  setSenderPop,
  onStartDm,
  onCallUser,
  bottomRef,
}: Readonly<MessagesPaneProps>) {
  return (
    <div className="flex-1 overflow-y-auto bg-white px-5 py-5 dark:bg-dark-2">
      {messages.length === 0 ? (
        <div className="flex h-full items-center justify-center">
          <p className="text-sm text-dark-5 dark:text-dark-6">
            {mode === "dm"
              ? `Start your conversation with ${conversationName ?? "this user"}`
              : `No messages in #${channelName ?? "channel"} yet. Start the conversation!`}
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          {messages.map((msg, idx) => (
            <MessageTimelineRow
              key={msg.id}
              mode={mode}
              msg={msg}
              prevMsg={messages[idx - 1]}
              senderPop={senderPop}
              setSenderPop={setSenderPop}
              onStartDm={onStartDm}
              onCallUser={onCallUser}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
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

function ChatAreaBody({
  mode,
  channelName,
  conversationName,
  messages,
  senderPop,
  setSenderPop,
  bottomRef,
  inputRef,
  input,
  onInputChange,
  onEmoji,
  onSend,
  onStartDm,
  onCallUser,
  onKeyDown,
}: Readonly<Omit<ChatAreaShellProps, "onCall">>) {
  const placeholder = getComposerPlaceholder(mode, channelName, conversationName);

  return (
    <>
      <MessagesPane
        mode={mode}
        messages={messages}
        channelName={channelName}
        conversationName={conversationName}
        senderPop={senderPop}
        setSenderPop={setSenderPop}
        onStartDm={onStartDm}
        onCallUser={onCallUser}
        bottomRef={bottomRef}
      />
      <Composer
        inputRef={inputRef}
        placeholder={placeholder}
        input={input}
        onInputChange={onInputChange}
        onKeyDown={onKeyDown}
        onEmoji={onEmoji}
        onSend={onSend}
      />
    </>
  );
}

function ChatAreaShell({ mode, channelName, conversationName, messages, senderPop, setSenderPop, bottomRef, inputRef, input, onInputChange, onCall, onEmoji, onSend, onStartDm, onCallUser, onKeyDown }: Readonly<ChatAreaShellProps>) {
  const meta = getHeaderMeta(mode, channelName ? ({ name: channelName, isPrivate: false } as ChannelItem) : null, mode === "dm" ? ({ otherUserName: conversationName, otherUserAvatar: null } as DmConversation) : null);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <ChatHeader
        mode={mode}
        headerName={meta.headerName}
        headerSub={meta.headerSub}
        headerAvatar={meta.headerAvatar}
        onCall={onCall}
      />
      <ChatAreaBody
        mode={mode}
        channelName={channelName}
        conversationName={conversationName}
        messages={messages}
        senderPop={senderPop}
        setSenderPop={setSenderPop}
        bottomRef={bottomRef}
        inputRef={inputRef}
        input={input}
        onInputChange={onInputChange}
        onEmoji={onEmoji}
        onSend={onSend}
        onStartDm={onStartDm}
        onCallUser={onCallUser}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

export function DmChatAreaContent({
  mode,
  channel,
  conversation,
  messages,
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
    <ChatAreaShell
      mode={mode}
      channelName={channel?.name}
      conversationName={conversation?.otherUserName}
      messages={messages}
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
      onKeyDown={onKeyDown}
    />
  );
}
