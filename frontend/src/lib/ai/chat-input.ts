import { z } from "zod";

// Threads are capped at 200 messages on the highest plan (backend ai-conversations MESSAGE_LIMITS).
const MAX_MESSAGES = 250;
const MAX_MESSAGE_LENGTH = 20_000;

/** The body the AI chat page posts. Anything else it sends (such as `context`) is dropped: the server fetches its own. */
export const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(MAX_MESSAGE_LENGTH),
      }),
    )
    .min(1)
    .max(MAX_MESSAGES),
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Mirrors the backend ApplyLeaveDto, so arguments the model invents never reach the API unchecked. */
export const leaveArgsSchema = z.object({
  leaveType: z.enum(["ANNUAL", "SICK", "CASUAL", "MATERNITY", "PATERNITY", "UNPAID", "OTHER", "WORK_FROM_HOME"]),
  startDate: z.string().regex(DAY),
  endDate: z.string().regex(DAY),
  reason: z.string().trim().min(5).max(1000),
});

export type LeaveArgs = z.infer<typeof leaveArgsSchema>;
