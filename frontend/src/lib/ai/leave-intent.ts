import type { ChatMessage } from "./providers";

const LEAVE_REQUEST_RE = /\b(apply|submit|request|take|book)\s+(for\s+)?((a|an|my|some|the)\s+)?([\w-]+\s+){0,3}(leave|days?\s+off|vacation|sick\s+day|work\s+from\s+home|wfh)\b/i;
const QUESTION_RE = /\?|\bplease\s+(\w+\s+)?(provide|share|tell|specify|confirm|give|choose|let)\b|\blet me know\b/i;
const LEAVE_DETAIL_RE = /\b(leave|vacation|sick|wfh|work(ing)? from home|time off|days? off|dates?|days?|start|end|reason)\b/i;

/** The server puts one of these in front of its answer after a saved request, so later messages can tell it was made. */
export const LEAVE_SUBMITTED = {
  pending: "Leave request submitted successfully and is pending approval.",
  approved: "Leave request submitted and approved automatically.",
} as const;

const reportsSubmission = (text: string) => Object.values(LEAVE_SUBMITTED).some((line) => text.includes(line));

/**
 * Whether the last message may lead to a leave request: it asks for leave itself, or it answers the assistant's
 * question about a request that has not been made yet. The model still decides whether to submit anything.
 */
export function isLeaveAction(messages: ChatMessage[]): boolean {
  const last = messages.at(-1);
  if (last?.role !== "user") return false;
  if (LEAVE_REQUEST_RE.test(last.content)) return true;

  const question = messages.at(-2);
  if (question?.role !== "assistant" || !QUESTION_RE.test(question.content) || !LEAVE_DETAIL_RE.test(question.content)) return false;

  const asked = messages.findLastIndex((m) => m.role === "user" && LEAVE_REQUEST_RE.test(m.content));
  return asked >= 0 && !messages.slice(asked).some((m) => m.role === "assistant" && reportsSubmission(m.content));
}
