"use server";

import { requireAuth } from "@/lib/session";
import { api } from "@/lib/api-client";

export type MyProfileSummary = {
  name: string;
  employeeCode: string;
  title: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  employmentType: string;
  department: string | null;
  manager: { name: string; title: string } | null;
  /** YYYY-MM-DD */
  startDate: string;
  tenureMonths: number;
  /** null means the company's default hours apply. */
  schedule: { name: string; start: string; end: string } | null;
  directReports: number;
};

export type MyMonthSummary = {
  /** "2026-12" */
  label: string;
  workingDays: number;
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  onLeave: number;
  remote: number;
  hoursWorked: number;
  /** "09:12" in company time, or null when there was no check-in. */
  avgCheckIn: string | null;
};

export type MyUpcomingLeave = {
  items: { id: string; leaveType: string; startDate: string; endDate: string; days: number; status: "PENDING" | "APPROVED" }[];
  total: number;
};

export type MyDashboard = {
  profile: MyProfileSummary | null;
  month: MyMonthSummary;
  upcomingLeave: MyUpcomingLeave;
  myRequests: { leavePending: number; claimsPending: number; correctionsPending: number };
  tasks: { open: number; overdue: number; dueThisWeek: number };
  latestPayslip: { month: number; year: number; gross: number; net: number } | null;
  holidaysAhead: { date: string; name: string }[];
};

/** The signed-in user's own figures for "My Dashboard". */
export async function getMyDashboard(): Promise<MyDashboard> {
  await requireAuth();
  return api.get<MyDashboard>("/dashboard/me");
}
