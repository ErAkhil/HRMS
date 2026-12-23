"use client";

import { Fragment, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import { MessageBubble, type AnyMessage, type SenderPopup } from "./dm-message-bubble";
import { formatDateSeparator, formatDuration, formatTimestamp, isSameDay, parseCallContent } from "./dm-chat-time-utils";
import { useKeepScroll } from "./use-keep-scroll";

interface MessagesPaneProps {
  mode: "channel" | "dm";
  messages: AnyMessage[];
  channelName?: string;
  conversationName?: string;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  senderPop: SenderPopup | null;
  setSenderPop: Dispatch<SetStateAction<SenderPopup | null>>;
  onStartDm?: (userId: string, name: string) => void;
  onCallUser?: (userId: string, name: string, type: "audio" | "video") => void;
  bottomRef: RefObject<HTMLDivElement | null>;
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

      <div data-message-row>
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
      </div>
    </Fragment>
  );
}

export function MessagesPane({
  mode,
  messages,
  channelName,
  conversationName,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  senderPop,
  setSenderPop,
  onStartDm,
  onCallUser,
  bottomRef,
}: Readonly<MessagesPaneProps>) {
  const paneRef = useRef<HTMLDivElement>(null);
  useKeepScroll(paneRef);

  return (
    <div ref={paneRef} className="relative flex-1 overflow-y-auto bg-white px-5 py-5 [overflow-anchor:none] dark:bg-dark-2">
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
          {hasOlder && (
            <div className="flex justify-center pb-2">
              <button
                onClick={onLoadOlder}
                disabled={loadingOlder}
                className="rounded-lg border border-gray-3 px-3 py-1.5 text-xs font-medium text-primary-600 hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-primary-300 dark:hover:bg-dark-3"
              >
                {loadingOlder ? "Loading…" : "Load older messages"}
              </button>
            </div>
          )}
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
