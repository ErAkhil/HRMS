import type { AiPlanInfo } from "@/lib/actions/ai-conversations";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

export type HistoryEntry = { role: "user" | "assistant"; content: string };

export const REQUEST_HISTORY_LIMIT = 12;

/** An error whose message was written for the user. */
export class ReplyError extends Error {}

export function getProcessingStatus(message: string): string {
  if (/payroll|payout|salary|gross.*pay|net.*pay|total.*pay|disburs/i.test(message)) return "Fetching payroll data…";
  if (/leave|vacation|days off|leave balance|leave request/i.test(message)) return "Fetching leave data…";
  if (/attendance|present|on time|late|clock in|punch|check in/i.test(message)) return "Fetching attendance records…";
  if (/task|todo|overdue|assignment|project/i.test(message)) return "Fetching task data…";
  if (/insight|trend|report|analytics|performance|stat|metric|dashboard|overview/i.test(message)) return "Fetching HR analytics…";
  if (/employee|team|headcount|roster|staff|member/i.test(message)) return "Fetching employee data…";
  if (/department|dept|cost breakdown/i.test(message)) return "Fetching department data…";
  return "Thinking…";
}

export function getHistoryLimitLabel(planInfo: AiPlanInfo, conversationCount: number): string | null {
  if (!planInfo.historyEnabled) {
    return null;
  }
  if (planInfo.maxConversations) {
    return `${conversationCount}/${planInfo.maxConversations} saved`;
  }
  return "Unlimited history";
}

export function getConversationTitle(message: string): string {
  if (message.length > 60) {
    return message.slice(0, 57) + "...";
  }
  return message;
}

/** Streams the reply, calling onChunk with the text so far. */
export async function streamReply(
  history: HistoryEntry[],
  context: string,
  signal: AbortSignal,
  onChunk: (contentSoFar: string) => void,
  onFirstVisibleContent: () => void,
): Promise<string> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: history, context }),
    signal,
  });

  if (res.status === 403 || res.status === 503) {
    const body = await res.json().catch(() => null) as { message?: string } | null;
    throw new ReplyError(body?.message ?? "The AI Assistant is unavailable right now.");
  }
  if (!res.ok || !res.body) {
    throw new Error("Request failed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let assistantContent = "";
  let firstVisibleContentShown = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    assistantContent += decoder.decode(value, { stream: true });
    if (!firstVisibleContentShown && assistantContent.trim().length > 0) {
      firstVisibleContentShown = true;
      onFirstVisibleContent();
    }
    onChunk(assistantContent);
  }

  return assistantContent;
}
