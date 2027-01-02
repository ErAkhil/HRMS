import type { Plan } from "@prisma/client";

/**
 * How each table reaches a company, and the lowest plan whose pages show it (from @MinPlan on the controllers).
 * `plan: null` marks tables that are fine to leave empty: sign-in plumbing, opt-in settings, one-off events.
 */
export type TableSpec = { table: string; org: string; join?: string; plan: Plan | null; label?: string; where?: string };

const direct = (table: string, plan: Plan | null): TableSpec => ({ table, org: 't."orgId"', plan });
const byEmployee = (table: string, plan: Plan | null, column = "employeeId"): TableSpec =>
  ({ table, org: 'e."orgId"', join: `JOIN employees e ON e.id = t."${column}"`, plan });
const byUser = (table: string, plan: Plan | null): TableSpec => ({ table, org: 'u."orgId"', join: 'JOIN users u ON u.id = t."userId"', plan });
const byParent = (table: string, parent: string, column: string, plan: Plan | null): TableSpec =>
  ({ table, org: 'p."orgId"', join: `JOIN ${parent} p ON p.id = t."${column}"`, plan });

export const ORG_TABLES: TableSpec[] = [
  // People and setup
  direct("users", "BASIC"),
  direct("employees", "BASIC"),
  direct("departments", "BASIC"),
  direct("salary_revisions", "BASIC"),
  direct("office_locations", "BASIC"),
  direct("work_schedules", "BASIC"),
  direct("shift_assignments", "BASIC"),
  direct("holidays", "BASIC"),
  direct("leave_policies", null),
  direct("subscriptions", null),
  direct("invitations", null),
  direct("workflows", "BASIC"),
  direct("audit_logs", "BASIC"),
  direct("email_logs", "BASIC"),
  direct("announcements", "BASIC"),
  byParent("announcement_acks", "announcements", "announcementId", "BASIC"),
  byUser("accounts", null),
  byUser("sessions", null),
  byUser("password_reset_tokens", null),
  // Time
  byEmployee("attendance_records", "BASIC"),
  { table: "break_periods", org: 'e."orgId"', join: 'JOIN attendance_records a ON a.id = t."recordId" JOIN employees e ON e.id = a."employeeId"', plan: null },
  byEmployee("leave_requests", "BASIC"),
  byEmployee("leave_balances", "BASIC"),
  direct("approval_chains", "PRO"),
  byParent("approval_chain_steps", "approval_chains", "chainId", "PRO"),
  { table: "leave_approvals", org: 'e."orgId"', join: 'JOIN leave_requests l ON l.id = t."leaveRequestId" JOIN employees e ON e.id = l."employeeId"', plan: "PRO" },
  direct("delegations", "PRO"),
  direct("attendance_corrections", "PRO"),
  direct("comp_offs", "PRO"),
  direct("timesheets", "PRO"),
  byParent("timesheet_entries", "timesheets", "timesheetId", "PRO"),
  direct("activity_logs", "PRO_PLUS"),
  direct("idle_periods", "PRO_MAX"),
  direct("idle_alerts", "PRO_MAX"),
  // Money
  direct("payroll_runs", "PRO"),
  byEmployee("payslips", "PRO"),
  byEmployee("claims", "PRO"),
  // Statutory payroll (tax/ and payroll settings are PRO, like payroll)
  direct("payroll_settings", "PRO"),
  direct("tax_regime_choices", "PRO"),
  direct("tax_declarations", "PRO"),
  direct("prior_incomes", "PRO"),
  direct("tds_challans", "PRO"),
  // Paid online only; demo companies have no Razorpay payments.
  direct("billing_payments", null),
  direct("billing_invoices", null),
  { ...direct("employees", "PRO"), label: "employees with PAN", where: 't.pan IS NOT NULL' },
  { ...direct("employees", "PRO"), label: "employees with office", where: 't."officeLocationId" IS NOT NULL' },
  { ...direct("employees", null), label: "employees with ESI no.", where: 't."esiNumber" IS NOT NULL' },
  { ...direct("office_locations", "PRO"), label: "offices with state", where: "t.state IS NOT NULL" },
  { ...byEmployee("payslips", "PRO"), label: "payslips statutory", where: 't."taxRegime" IS NOT NULL' },
  { ...byEmployee("payslips", null), label: "payslips with ESI", where: 't."esiDeduction" > 0' },
  { ...byEmployee("payslips", null), label: "payslips with PT", where: 't."professionalTax" > 0' },
  // Work
  direct("projects", "PRO"),
  direct("tasks", "PRO"),
  direct("tickets", "PRO"),
  byParent("ticket_comments", "tickets", "ticketId", "PRO"),
  direct("employee_documents", "PRO"),
  direct("letter_templates", "PRO"),
  direct("issued_letters", "PRO"),
  direct("assets", "PRO_PLUS"),
  byParent("asset_assignments", "assets", "assetId", "PRO_PLUS"),
  // Growth
  byEmployee("goals", "PRO"),
  byEmployee("performance_reviews", "PRO", "revieweeId"),
  direct("kudos", "PRO"),
  direct("pulse_surveys", "PRO"),
  byParent("pulse_participations", "pulse_surveys", "surveyId", "PRO"),
  byParent("pulse_responses", "pulse_surveys", "surveyId", "PRO"),
  direct("courses", "PRO_PLUS"),
  byEmployee("course_enrollments", "PRO_PLUS"),
  byEmployee("employee_certifications", "PRO_PLUS"),
  direct("job_postings", "PRO_PLUS"),
  byParent("candidates", "job_postings", "jobId", "PRO_PLUS"),
  // Lifecycle and communication
  byEmployee("onboarding_records", "PRO_MAX"),
  byEmployee("exit_checklists", "PRO_MAX"),
  direct("channels", "PRO_MAX"),
  byParent("channel_participants", "channels", "channelId", "PRO_MAX"),
  byParent("messages", "channels", "channelId", "PRO_MAX"),
  direct("direct_conversations", "PRO_MAX"),
  byParent("direct_messages", "direct_conversations", "conversationId", "PRO_MAX"),
  direct("video_calls", "PRO_MAX"),
  byParent("call_participants", "video_calls", "callId", "PRO_MAX"),
  direct("meetings", "PRO_MAX"),
  byParent("meeting_participants", "meetings", "meetingId", "PRO_MAX"),
  direct("ai_conversations", "PRO_MAX"),
  byParent("ai_messages", "ai_conversations", "conversationId", "PRO_MAX"),
];

/** Not tied to a company. */
export const GLOBAL_TABLES = ["talent_introductions", "signup_requests", "job_locks", "verification_tokens"] as const;

// Same order as PLAN_RANK in src/plan/plan.service.ts, which can't be imported here without loading Nest and Redis.
const RANK: Record<Plan, number> = { BASIC: 0, PRO: 1, PRO_PLUS: 2, PRO_MAX: 3 };
export const expected = (spec: TableSpec, plan: Plan) => spec.plan !== null && RANK[plan] >= RANK[spec.plan];
