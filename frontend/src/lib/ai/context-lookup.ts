import type { ChatMessage } from "./providers";
import { isLeaveAction } from "./leave-intent";

const LEAVE_BALANCE_RE = /\bleave balance\b|\bleave (left|remaining)\b|\bhow (many|much)\b.*\bleave\b/i;
// The context only holds the annual balance, so other questions about leave need the model.
const OTHER_LEAVE_RE = /\b(sick|casual|maternity|paternity|unpaid|comp|request(s|ed)?|pending|approved|rejected)\b/i;
const TASK_RE = /\bpending tasks?\b|\bhow many tasks?\b|\btasks? pending\b|\boverdue tasks?\b/i;
const ATTENDANCE_TODAY_RE = /\btoday.*attendance\b|\bam i (checked|clocked) in\b|\bcheck.?in status\b|\battendance today\b/i;

const ABOUT_ME_RE = /\b(i|i'm|i've|my|me|mine)\b/i;
const ABOUT_OTHERS_RE = /\b(team|teams|everyone|anyone|employees?|people|persons?|staff|who|company|org|organi[sz]ation|departments?|reports?|colleagues?|members?|\w+'s)\b/i;

const asksAboutSelf = (message: string) =>
  ABOUT_ME_RE.test(message) && !ABOUT_OTHERS_RE.test(message.replace(/\b(what|how|when|where|today|it|that)'s\b/gi, ""));

/** Answers a question about the user's own figures straight from their context; null leaves it to the model. */
export function tryContextLookup(messages: ChatMessage[], context: string): string | null {
  const last = messages.at(-1);
  if (last?.role !== "user") return null;
  const message = last.content;
  if (!context || isLeaveAction(messages) || !asksAboutSelf(message)) return null;

  if (LEAVE_BALANCE_RE.test(message) && !OTHER_LEAVE_RE.test(message)) {
    const match = /Annual leave remaining:\s*([^\n]+)/i.exec(context);
    if (match) return `Your annual leave remaining is **${match[1].trim()}**.\n\n[Manage leave →](/leave)`;
  }

  if (TASK_RE.test(message)) {
    const pending = /Pending tasks:\s*(\d+)/i.exec(context)?.[1];
    const overdue = /Overdue tasks:\s*(\d+)/i.exec(context)?.[1] ?? "0";
    if (pending) {
      const overdueNote = Number(overdue) > 0 ? `, **${overdue} overdue**` : "";
      return `You have **${pending} pending tasks**${overdueNote}.\n\n[View tasks →](/tasks)`;
    }
  }

  if (ATTENDANCE_TODAY_RE.test(message)) {
    const match = /Attendance:\s*([^\n]+)/i.exec(context);
    if (match) return `Your attendance today: **${match[1].trim()}**.\n\n[View attendance →](/attendance)`;
  }

  return null;
}
