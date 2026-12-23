import { auth } from "@/auth";
import { chatRequestSchema, leaveArgsSchema, type LeaveArgs } from "@/lib/ai/chat-input";
import { formatAttendanceData, type AttendanceStatusCount } from "@/lib/ai/attendance-summary";
import { tryContextLookup } from "@/lib/ai/context-lookup";
import { clientAddressHeaders } from "@/lib/client-address";
import { isLeaveAction, LEAVE_SUBMITTED } from "@/lib/ai/leave-intent";
import { AiUnavailableError, decideTool, streamChat, type AiTool, type ChatMessage } from "@/lib/ai/providers";
import type { Plan } from "@/types/domain";
import { NextRequest } from "next/server";

const DATA_FETCH_TIMEOUT_MS = 3_000;
const PLAN_CHECK_TIMEOUT_MS = 2_000;
const REQUIRED_PLAN: Plan = "PRO_MAX";
const MAX_CONTEXT_MESSAGES = 8;
const RAG_CACHE_TTL_MS = 300_000;
const RAG_CACHE_MAX_ENTRIES = 500;
const ragCache = new Map<string, { expiresAt: number; data: unknown }>();

const BASE_SYSTEM = `You are Monja AI, an intelligent HR assistant embedded inside the Monja HRMS platform. You help employees and managers with:
- HR policies, leave, attendance, and payroll queries
- Performance reviews and goal tracking
- Recruitment and onboarding processes
- Task and project management
- Team analytics and insights

Be concise, professional, and action-oriented. Use markdown formatting (bold headings, bullet lists, tables) to structure longer responses. Always include relevant links when mentioning specific modules or reports. When you have real data injected by the system, use it directly in your response with proper formatting and numerical values.

CRITICAL RULES — never break these:
1. NEVER claim to have submitted, approved, cancelled, or performed any action unless you actually called a tool and received a success response.
2. If a tool call fails, report the exact error — do not say the action succeeded.
3. If no tool exists for a requested action, say so clearly and give the direct link to do it manually.
4. Links must be paths inside this app that start with a slash, such as [Leave](/leave), [Attendance](/attendance), [Tasks](/tasks) or [Payroll reports](/reports/payroll). NEVER add a domain name.
5. NEVER invent figures. If the data the user wants is not in this prompt, say you don't have it and link to the page that shows it.`;

const ROLE_INSTRUCTIONS: Record<string, string> = {
  SUPER_ADMIN: "You are talking to a Super Admin. You may discuss all HR data of their own company, and how to manage companies and plans under Organizations. You have no data about other companies' people. Provide comprehensive admin-level answers.",
  HR_ADMIN: "You are talking to an HR Administrator. You may discuss all employee data, payroll, leave approvals, recruitment, and org-wide reports. Provide detailed HR management answers.",
  MANAGER: "You are talking to a Manager. You may discuss their team members' data, team leave requests, performance reviews for direct reports, and team analytics. Do NOT reveal data about employees outside their team.",
  EMPLOYEE: "You are talking to an Employee. You may only discuss their own personal data: their payslips, leave balances, attendance, tasks, and goals. Do NOT reveal any other employee's data. If asked about others, politely explain you can only help with their own information.",
};

type QueryType = 'payroll' | 'leave' | 'attendance' | 'tasks' | 'insights' | 'employees' | 'departments' | 'unknown';

interface QueryDetectionResult {
  type: QueryType;
  month?: number;
  year?: number;
  monthGiven?: boolean;
  timeframe?: string;
}

type PayrollSummaryData = {
  month: number;
  year: number;
  totalGross: number;
  totalNet: number;
  totalDeductions: number;
  employeeCount: number;
  status: string;
};

type InsightsData = {
  hasData: boolean;
  latestTotal: number;
  avgSalary: number;
  headcount: number;
  latestNet: number;
  trend?: Array<{ label: string }>;
  deptCosts?: Array<{ dept: string; count: number; grossTotal: number }>;
};

type LeaveSummaryData = {
  pendingCount: number;
  approvedCount: number;
  totalCount: number;
};

type TaskSummaryData = {
  pending: number;
  overdue: number;
  completedToday: number;
};

// Month mapping for detection
const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

// Comprehensive query detection
function detectQueryType(message: string): QueryDetectionResult {
  const lowerMessage = message.toLowerCase();
  
  // Payroll queries
  if (/payroll|payout|salary|gross.*pay|net.*pay|total.*pay|disburs/i.test(message)) {
    return parseMonthYear(lowerMessage, 'payroll');
  }
  
  // Leave queries
  if (/leave|vacation|days off|leave balance|leave pending|leave request/i.test(message)) {
    return parseMonthYear(lowerMessage, 'leave');
  }
  
  // Attendance queries
  if (/attendance|present|absent|on time|late|early|clock in|punch|check in|attendance rate/i.test(message)) {
    return parseMonthYear(lowerMessage, 'attendance');
  }
  
  // Task queries
  if (/task|todo|pending.*task|overdue|assignment|project|work/i.test(message)) {
    return { type: 'tasks', timeframe: extractTimeframe(lowerMessage) };
  }
  
  // Insights/Analytics queries
  if (/insight|trend|report|analytics|performance|stat|metric|dashboard|overview|summary/i.test(message)) {
    return parseMonthYear(lowerMessage, 'insights');
  }
  
  // Employee/Team queries
  if (/employee|team|headcount|roster|staff|member|colleague/i.test(message)) {
    return { type: 'employees' };
  }
  
  // Department queries
  if (/department|dept|team cost|cost breakdown|payroll.*department|department.*payroll/i.test(message)) {
    return parseMonthYear(lowerMessage, 'departments');
  }
  
  return { type: 'unknown' };
}

function parseMonthYear(message: string, type: QueryType): QueryDetectionResult {
  let month: number | undefined;
  let year: number | undefined;
  
  // Find month
  for (const [monthName, monthNum] of Object.entries(MONTHS)) {
    if (new RegExp(`\\b${monthName}\\b`).test(message)) {
      month = monthNum;
      break;
    }
  }
  
  // Find year
  const yearRegex = /\b(202\d)\b/;
  const yearMatch = yearRegex.exec(message);
  if (yearMatch) {
    year = Number.parseInt(yearMatch[1], 10);
  }
  
  const monthGiven = month !== undefined;

  // Defaults
  if (!month) month = new Date().getMonth() + 1;
  if (!year) year = new Date().getFullYear();
  
  return { type, month, year, monthGiven };
}

function extractTimeframe(message: string): string {
  if (/today|today/.test(message)) return 'today';
  if (/this week|this week/.test(message)) return 'week';
  if (/this month|this month/.test(message)) return 'month';
  if (/pending|overdue/.test(message)) return 'pending';
  return 'all';
}

async function fetchJsonFast<T>(url: string, token: string): Promise<T | null> {
  return fetchCached(url, token, (response) => response.json() as Promise<T>);
}

async function fetchCached<T>(url: string, token: string, read: (response: Response) => Promise<T>): Promise<T | null> {
  const now = Date.now();
  // Keyed by token too: the same URL returns different data for each user and organization.
  const cacheKey = `${token}:${url}`;
  const cached = ragCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, ...(await clientAddressHeaders()) },
      signal: AbortSignal.timeout(DATA_FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return null;

    const data = await read(response);
    for (const [key, entry] of ragCache) if (entry.expiresAt <= now) ragCache.delete(key);
    // Maps iterate in insertion order, so the first keys are the oldest.
    for (const key of ragCache.keys()) {
      if (ragCache.size < RAG_CACHE_MAX_ENTRIES) break;
      ragCache.delete(key);
    }
    ragCache.set(cacheKey, { expiresAt: now + RAG_CACHE_TTL_MS, data });
    return data;
  } catch {
    return null;
  }
}

// Data fetching helpers
async function fetchPayrollData(month: number, year: number, apiUrl: string, token: string) {
  return fetchJsonFast<PayrollSummaryData>(`${apiUrl}/payroll/summary/${year}/${month}`, token);
}

async function fetchInsightsData(apiUrl: string, token: string) {
  return fetchJsonFast<InsightsData>(`${apiUrl}/payroll/insights`, token);
}

async function fetchLeaveData(apiUrl: string, token: string) {
  return fetchJsonFast<LeaveSummaryData>(`${apiUrl}/leave/summary`, token);
}

async function fetchAttendanceData(month: number, year: number, apiUrl: string, token: string) {
  return fetchJsonFast<AttendanceStatusCount[]>(`${apiUrl}/attendance/summary?month=${month}&year=${year}`, token);
}

async function fetchTaskData(apiUrl: string, token: string) {
  return fetchJsonFast<TaskSummaryData>(`${apiUrl}/tasks/summary`, token);
}

// Format data for AI context
function formatPayrollData(data: PayrollSummaryData): string {
  if (!data) return '';
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `
## Payroll Summary - ${monthNames[data.month - 1]} ${data.year}
- **Total Gross Payout**: ₹${data.totalGross?.toLocaleString('en-IN') || '0'}
- **Total Net Payout**: ₹${data.totalNet?.toLocaleString('en-IN') || '0'}
- **Total Deductions**: ₹${data.totalDeductions?.toLocaleString('en-IN') || '0'}
- **Employee Count**: ${data.employeeCount || '0'}
- **Status**: ${data.status || 'N/A'}
[View detailed payroll report](/reports/payroll)`;
}

function formatInsightsData(data: InsightsData): string {
  if (!data?.hasData) return '';
  const deptBreakdown = data.deptCosts?.length
    ? "\n### Department-wise Breakdown\n" +
      data.deptCosts
        .slice(0, 5)
        .map((d) => `- **${d.dept}**: ${d.count} employees, ₹${d.grossTotal?.toLocaleString('en-IN') || '0'}`)
        .join("\n")
    : "";

  return `
## Latest payroll run and headcount
- **Payroll month**: ${data.trend?.at(-1)?.label ?? 'N/A'}
- **Total Payroll**: ₹${data.latestTotal?.toLocaleString('en-IN') || '0'}
- **Avg Salary**: ₹${data.avgSalary?.toLocaleString('en-IN') || '0'}
- **Headcount**: ${data.headcount || '0'}
- **Net Payout**: ₹${data.latestNet?.toLocaleString('en-IN') || '0'}
${deptBreakdown}
[View full analytics dashboard](/dashboard)`;
}

function formatLeaveData(data: LeaveSummaryData, ownOnly: boolean): string {
  if (!data) return '';
  return `
## ${ownOnly ? "The user's own leave requests" : "Leave requests of the whole company"} (all time)
- **Pending**: ${data.pendingCount || '0'}
- **Approved**: ${data.approvedCount || '0'}
- **Total Requests**: ${data.totalCount || '0'}
[View leave](${ownOnly ? "/leave" : "/leave/approvals"})`;
}

function formatTaskData(data: TaskSummaryData, ownOnly: boolean): string {
  if (!data) return '';
  return `
## ${ownOnly ? "The user's own tasks" : "Tasks of the whole company"}
- **Total Pending**: ${data.pending || '0'}
- **Overdue**: ${data.overdue || '0'}
- **Completed Today**: ${data.completedToday || '0'}
[View all tasks](/tasks)`;
}


function buildSystemPrompt(roleInstruction: string, enhancedContext: string): string {
  const parts = [BASE_SYSTEM, roleInstruction];
  if (enhancedContext) {
    parts.push(enhancedContext);
  }
  return parts.join("\n\n");
}

function detectSmallTalk(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;

  return /^(hi|hello|hey|yo|hii+|heyy+|good morning|good afternoon|good evening|thanks|thank you)[!.?]*$/.test(normalized);
}

function getSmallTalkResponse(userName?: string): string {
  const name = userName?.trim() ? ` ${userName.trim()}` : "";
  return `Hi${name}! I am ready. Ask me anything about payroll, leave, attendance, tasks, or reports and I will fetch live data if available.`;
}

// Payroll figures and company-wide leave and task counts are only for these roles; the API gives others their own, or none.
const COMPANY_WIDE_ROLES = new Set(["HR_ADMIN", "SUPER_ADMIN"]);

async function resolveDataContext(
  queryDetection: QueryDetectionResult,
  apiUrl: string,
  token: string,
  role: string,
): Promise<string> {
  switch (queryDetection.type) {
    case 'payroll': {
      if (!COMPANY_WIDE_ROLES.has(role)) return "";
      if (!queryDetection.month || !queryDetection.year) return "";
      const payrollData = await fetchPayrollData(queryDetection.month, queryDetection.year, apiUrl, token);
      if (payrollData) return formatPayrollData(payrollData);
      if (queryDetection.monthGiven) return "";
      // This month's payroll may not have run yet, so show the latest one.
      const latest = await fetchInsightsData(apiUrl, token);
      return latest ? formatInsightsData(latest) : "";
    }
    case 'insights': {
      if (!COMPANY_WIDE_ROLES.has(role)) return "";
      const insightsData = await fetchInsightsData(apiUrl, token);
      return insightsData ? formatInsightsData(insightsData) : "";
    }
    case 'leave': {
      const leaveData = await fetchLeaveData(apiUrl, token);
      return leaveData ? formatLeaveData(leaveData, !COMPANY_WIDE_ROLES.has(role)) : "";
    }
    case 'attendance': {
      if (!queryDetection.month || !queryDetection.year) return "";
      const attendanceData = await fetchAttendanceData(queryDetection.month, queryDetection.year, apiUrl, token);
      return attendanceData ? formatAttendanceData(attendanceData, queryDetection.month, queryDetection.year) : "";
    }
    case 'tasks': {
      const taskData = await fetchTaskData(apiUrl, token);
      return taskData ? formatTaskData(taskData, !COMPANY_WIDE_ROLES.has(role)) : "";
    }
    default:
      return "";
  }
}

const TEXT_HEADERS = { "Content-Type": "text/plain; charset=utf-8" };
const encoder = new TextEncoder();

async function fetchServerContext(token: string, apiUrl: string): Promise<string> {
  return (await fetchCached(`${apiUrl}/ai-context`, token, (response) => response.text())) ?? "";
}

function toReadable(chunks: AsyncIterable<string>): ReadableStream {
  const iterator = chunks[Symbol.asyncIterator]();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (err) {
        console.error("AI answer cut off:", err instanceof Error ? err.message.slice(0, 200) : "unknown error");
        controller.enqueue(encoder.encode("\n\n_The answer was cut off. Please ask again._"));
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

// ── Tool use ─────────────────────────────────────────────────────────────────

const LEAVE_TOOL: AiTool = {
  name: "submit_leave_request",
  description: "Submit a real leave application in the HRMS system. Only call this when the user explicitly asks to apply or request leave, now or earlier in a request still being discussed. If they have not given the dates, ask for them instead of guessing.",
  parameters: {
    type: "object",
    properties: {
      leaveType: {
        type: "string",
        enum: ["ANNUAL", "SICK", "CASUAL", "MATERNITY", "PATERNITY", "UNPAID", "OTHER", "WORK_FROM_HOME"],
        description: "Type of leave. Default to ANNUAL if not specified. Use WORK_FROM_HOME when the user wants to work from home.",
      },
      startDate: {
        type: "string",
        description: "Start date in YYYY-MM-DD format. Resolve relative terms (today, tomorrow, next Monday) using the current date in the system context.",
      },
      endDate: {
        type: "string",
        description: "End date in YYYY-MM-DD format. Same as startDate for a single day.",
      },
      reason: {
        type: "string",
        description: "Reason for leave. If not specified by user, use 'Personal reasons'.",
      },
    },
    required: ["leaveType", "startDate", "endDate", "reason"],
  },
};

async function executeLeaveSubmission(
  args: LeaveArgs,
  token: string,
  apiUrl: string,
): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${apiUrl}/leave/requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string; error?: string };
      return { success: false, message: err.message ?? err.error ?? `Failed with status ${res.status}` };
    }
    const created = await res.json().catch(() => null) as { status?: string } | null;
    return {
      success: true,
      message: created?.status === "APPROVED"
        ? LEAVE_SUBMITTED.approved
        : LEAVE_SUBMITTED.pending,
    };
  } catch {
    return { success: false, message: "Network error — could not reach the server." };
  }
}

async function* startWith(first: string, rest: AsyncIterable<string>) {
  yield first;
  yield* rest;
}

async function handleWithTools(systemPrompt: string, messages: ChatMessage[], token: string, apiUrl: string): Promise<BodyInit> {
  const decision = await decideTool(systemPrompt, messages, LEAVE_TOOL);
  if (decision.kind === "text") return decision.text;

  const args = leaveArgsSchema.safeParse(decision.args);
  const result = args.success
    ? await executeLeaveSubmission(args.data, token, apiUrl)
    : { success: false, message: "The leave details were incomplete or invalid, so nothing was submitted. Ask the user for the leave type, dates (YYYY-MM-DD) and a reason of at least 5 characters." };
  const outcome = `${LEAVE_TOOL.name} has already run for the user's last message. Result: ${JSON.stringify(result)}. ${result.success ? "The user already sees that message above your answer, so don't repeat it: add the dates and leave type, and answer anything else they asked." : "Tell the user the outcome."}`;
  try {
    const answer = await streamChat(`${systemPrompt}\n\n${outcome}`, messages);
    return toReadable(result.success ? startWith(`${result.message}\n\n`, answer) : answer);
  } catch {
    // The request may already be saved, so the user must still hear what happened.
    return result.message;
  }
}

type PlanCheck = "allowed" | "plan" | "signed-out" | "unknown";

// The plan in the session is fixed at sign-in and may be out of date, so only the backend's answer counts.
// When it can't be confirmed the request is refused: a downgraded company must not keep a paid feature.
async function checkAiPlan(token: string, apiUrl: string | undefined): Promise<PlanCheck> {
  if (!apiUrl) return "unknown";
  try {
    const res = await fetch(`${apiUrl}/ai-conversations/plan-info`, {
      headers: { Authorization: `Bearer ${token}`, ...(await clientAddressHeaders()) },
      signal: AbortSignal.timeout(PLAN_CHECK_TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.ok) return "allowed";
    if (res.status === 403) return "plan";
    if (res.status === 401) return "signed-out";
  } catch { /* the backend can't be reached */ }
  return "unknown";
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  const token = session.accessToken;
  const plan = await checkAiPlan(token, apiUrl);
  if (plan === "plan") {
    return Response.json(
      { message: "The AI Assistant requires the PRO MAX plan. Ask your administrator to upgrade.", code: "PLAN_REQUIRED", requiredPlan: REQUIRED_PLAN },
      { status: 403 },
    );
  }
  if (plan === "signed-out") return new Response("Unauthorized", { status: 401 });
  if (plan === "unknown") {
    return Response.json({ message: "The AI Assistant is unavailable right now. Please try again in a moment." }, { status: 503 });
  }

  const body = chatRequestSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ message: "Invalid chat request" }, { status: 400 });
  const { messages } = body.data;
  const recentMessages = messages.slice(-MAX_CONTEXT_MESSAGES);
  const lastUserMessage = [...recentMessages].reverse().find((m) => m.role === "user")?.content || "";

  if (detectSmallTalk(lastUserMessage)) {
    return new Response(getSmallTalkResponse(session.user.name ?? undefined), { headers: TEXT_HEADERS });
  }

  const roleInstruction = ROLE_INSTRUCTIONS[session.user.role] ?? ROLE_INSTRUCTIONS.EMPLOYEE;

  // Never the context the browser sends: it goes into the system prompt, so it must come from the API.
  const resolvedContext = token && apiUrl ? await fetchServerContext(token, apiUrl) : "";

  const directAnswer = tryContextLookup(recentMessages, resolvedContext);
  if (directAnswer) return new Response(directAnswer, { headers: TEXT_HEADERS });

  let fetchedContext = "";
  const canFetchData = ["HR_ADMIN", "SUPER_ADMIN", "MANAGER"].includes(session.user.role);
  if (canFetchData && token && apiUrl) {
    try {
      fetchedContext = await resolveDataContext(detectQueryType(lastUserMessage), apiUrl, token, session.user.role);
    } catch { /* Fail gracefully */ }
  }

  const systemParts = [buildSystemPrompt(roleInstruction, resolvedContext)];
  if (fetchedContext) systemParts.push(fetchedContext);
  const fullSystemPrompt = systemParts.join("\n\n");

  // Route action queries through tool use so actions are real, not hallucinated
  const isAction = isLeaveAction(recentMessages);
  try {
    const reply = isAction && token && apiUrl
      ? await handleWithTools(fullSystemPrompt, recentMessages, token, apiUrl)
      : toReadable(await streamChat(fullSystemPrompt, recentMessages));
    return new Response(reply, { headers: TEXT_HEADERS });
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    return Response.json({ message: "The AI Assistant is unavailable right now. Please try again in a few minutes." }, { status: 503 });
  }
}
