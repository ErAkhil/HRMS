"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AI_GRADIENT, AI_ICON_PATH, SUGGESTIONS } from "../_data/ai-data";
import { MessageContent } from "./ai-message-content";
import type { Message } from "./ai-chat-logic";

function AiAvatar() {
  return (
    <div
      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
      style={{ background: AI_GRADIENT }}
    >
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={AI_ICON_PATH} />
      </svg>
    </div>
  );
}

function renderMessageBody(msg: Message): ReactNode {
  if (msg.role === "user") {
    return <p className="text-sm leading-relaxed">{msg.content}</p>;
  }
  if (msg.content) {
    return (
      <div className="text-[13.5px] leading-relaxed text-dark dark:text-gray-100 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-0.5 [&_strong]:font-semibold [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mb-1.5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:mb-1 [&_code]:rounded [&_code]:bg-gray-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_code]:font-mono [&_code]:text-rose-600 dark:[&_code]:bg-dark-3 dark:[&_code]:text-rose-400 [&_a]:text-primary-600 [&_a]:underline-offset-2 hover:[&_a]:underline [&_table]:text-xs [&_th]:font-semibold [&_th]:py-1 [&_th]:px-2 [&_td]:py-1 [&_td]:px-2">
        <MessageContent content={msg.content} />
      </div>
    );
  }
  return (
    <div className="flex items-end gap-1 h-5">
      <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-bounce" style={{ animationDelay: "0ms" }} />
      <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-bounce" style={{ animationDelay: "180ms" }} />
      <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-bounce" style={{ animationDelay: "360ms" }} />
    </div>
  );
}

export function AiWelcome({ userName, onSuggestion }: Readonly<{ userName: string; onSuggestion: (text: string) => void }>) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-12">
      <div
        className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl text-white shadow-lg"
        style={{ background: AI_GRADIENT }}
      >
        <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={AI_ICON_PATH} />
        </svg>
      </div>
      <h2 className="mb-1 text-2xl font-bold tracking-tight text-dark dark:text-white">
        Hello, {userName}!
      </h2>
      <p className="mb-10 text-sm text-dark-5 dark:text-dark-6">
        I have access to your live HR data. Ask me anything.
      </p>
      <div className="grid w-full max-w-2xl grid-cols-2 gap-3">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            onClick={() => onSuggestion(s.label)}
            className="group flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md dark:border-dark-3 dark:bg-dark-2 dark:hover:border-primary-700"
          >
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-50 transition-colors group-hover:bg-primary-100 dark:bg-primary-900/30 dark:group-hover:bg-primary-900/50">
              <svg className="h-4 w-4 text-primary-600 dark:text-primary-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={s.icon} />
              </svg>
            </div>
            <p className="text-xs font-medium leading-snug text-dark dark:text-white">{s.label}</p>
          </button>
        ))}
      </div>
      <p className="mt-8 text-[11px] text-dark-5 dark:text-dark-6">
        Press <kbd className="rounded border border-gray-200 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-dark-3 dark:bg-dark-3">Enter</kbd> to send · <kbd className="rounded border border-gray-200 bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-dark-3 dark:bg-dark-3">Shift+Enter</kbd> for new line
      </p>
    </div>
  );
}

export function AiMessageThread({ messages }: Readonly<{ messages: Message[] }>) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-6 space-y-6">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex gap-3 ${
            msg.role === "user" ? "flex-row-reverse" : "flex-row"
          }`}
        >
          {msg.role === "assistant" && <AiAvatar />}
          <div
            className={`max-w-[80%] rounded-2xl px-4 py-3 ${
              msg.role === "user"
                ? "rounded-tr-sm bg-primary-600 text-white shadow-sm"
                : "rounded-tl-sm border border-gray-100 bg-white shadow-sm dark:border-dark-3 dark:bg-dark-2"
            }`}
          >
            {renderMessageBody(msg)}
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
