"use client";

interface Props {
  input: string;
  setInput: (value: string) => void;
  isStreaming: boolean;
  showProcessingLine: boolean;
  processingStatus: string;
  onSend: () => void;
}

export function AiChatInput({ input, setInput, isStreaming, showProcessingLine, processingStatus, onSend }: Readonly<Props>) {
  return (
    <div className="shrink-0 border-t border-gray-100 bg-white/95 px-6 py-4 backdrop-blur dark:border-dark-3 dark:bg-[#0f1117]/95">
      {/* Processing one-liner */}
      {isStreaming && showProcessingLine && (
        <div className="mb-3 flex items-center gap-2 overflow-hidden rounded-xl border border-sky-100 bg-gradient-to-r from-sky-50 via-indigo-50 to-violet-50 px-3 py-2 dark:border-indigo-900/40 dark:from-sky-900/15 dark:via-indigo-900/15 dark:to-violet-900/15">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-500" />
          </span>
          <span className="min-w-0 truncate text-xs font-medium text-sky-700 dark:text-sky-300">
            {processingStatus}
          </span>
        </div>
      )}

      {/* Text input */}
      <div className="mx-auto w-full max-w-3xl">
        <div className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 shadow-sm transition-all focus-within:border-primary-400 focus-within:bg-white focus-within:shadow-md dark:border-dark-3 dark:bg-dark-3 dark:focus-within:border-primary-600">
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            aria-label="Message to the AI assistant"
            placeholder="Ask anything about HR, payroll, leave, attendance…"
            rows={1}
            disabled={isStreaming}
            className="flex-1 resize-none overflow-hidden border-0 bg-transparent text-sm leading-relaxed text-dark placeholder-gray-400 outline-none ring-0 disabled:opacity-50 dark:text-white dark:placeholder-dark-5"
          />
          <button
            onClick={onSend}
            disabled={!input.trim() || isStreaming}
            className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm transition-all hover:bg-primary-700 hover:shadow disabled:opacity-40 disabled:shadow-none"
            aria-label="Send"
          >
            {isStreaming ? (
              <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            )}
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-gray-400 dark:text-dark-5">
          Monja AI can make mistakes. Verify critical information with HR.
        </p>
      </div>
    </div>
  );
}
