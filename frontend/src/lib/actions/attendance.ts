"use server";

import { requireAuth } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { AttendanceStatus } from "@/types/domain";
import { api } from "@/lib/api-client";

type AttendanceCoordinates = {
  latitude: number;
  longitude: number;
};

export type ClockResult = { ok: true } | { ok: false; error: string };

function failure(err: unknown, fallback: string): ClockResult {
  unstable_rethrow(err);
  return { ok: false, error: err instanceof Error ? err.message : fallback };
}

export type AttendanceRecord = {
  id: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  checkInLatitude: number | null;
  checkInLongitude: number | null;
  checkOutLatitude: number | null;
  checkOutLongitude: number | null;
  status: string;
  hoursWorked: number | null;
  breakMinutes: number;
  onBreak: boolean;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  overBreakMinutes: number | null;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    title: string;
    department: { name: string } | null;
  };
};

export type AttendanceStats = {
  total: number;
  present: number;
  late: number;
  onLeave: number;
  remote: number;
  absent: number;
  halfDay: number;
  onDuty: number;
  /** Working day only: expected people with no record yet. */
  notCheckedIn: number;
  workingDay: boolean;
};

export async function getTodayAttendance(): Promise<AttendanceRecord[]> {
  await requireAuth();
  return api.get<AttendanceRecord[]>("/attendance/today");
}

export async function getAttendanceStats(): Promise<AttendanceStats> {
  await requireAuth();
  return api.get<AttendanceStats>("/attendance/stats");
}

export async function getMonthlyHeatmap(month: number, year: number) {
  await requireAuth();
  return api.get<{ day: number; pct: number }[]>(`/attendance/heatmap?month=${month}&year=${year}`);
}

export type DeptReport = {
  dept: string;
  employeeCount: number;
  presentPct: number;
  avgHours: number;
  latePct: number;
  remotePct: number;
};

export async function getDeptAttendanceReport(month: number, year: number): Promise<DeptReport[]> {
  await requireAuth();
  return api.get<DeptReport[]>(`/attendance/dept-report?month=${month}&year=${year}`);
}

/** A finished break, or idle time taken off worked time. */
export type TimeSpan = { start: string; end: string };

export type MyTodayStatus = {
  id: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  checkInLatitude: number | null;
  checkInLongitude: number | null;
  checkOutLatitude: number | null;
  checkOutLongitude: number | null;
  status: string;
  hoursWorked: number | null;
  breakMinutes: number;
  breakStartedAt: string | null;
  autoClockedOut: boolean;
  regularized: boolean;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  overBreakMinutes: number | null;
  /** Only on /attendance/me/today. */
  breaks?: TimeSpan[];
  away?: TimeSpan[];
} | null;

export type MyAttendanceDay = {
  record: MyTodayStatus;
  day: string;
  workingDay: boolean;
  schedule: { name: string; start: string; end: string; breakMinutes: number; startsAt: string; endsAt: string };
  leave: { fullDayOff: boolean; halfOff: "FIRST" | "SECOND" | null; remote: boolean };
  requireLocation: boolean;
  /** PRO and above: punctuality flags, corrections, comp-off, On Duty. */
  advanced: boolean;
} | null;

export async function getMyAttendanceDay(): Promise<MyAttendanceDay> {
  await requireAuth();
  return api.get<MyAttendanceDay>("/attendance/me/today");
}

export async function getMyTodayStatus(): Promise<MyTodayStatus> {
  await requireAuth();
  return api.get<MyTodayStatus>("/attendance/me/status");
}

export async function getAttendanceSummary(month: number, year: number) {
  await requireAuth();
  return api.get<unknown[]>(`/attendance/summary?month=${month}&year=${year}`);
}

async function clock(path: string, body: object, fallback: string): Promise<ClockResult> {
  await requireAuth();
  try {
    await api.post<unknown>(path, body);
    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    return failure(err, fallback);
  }
}

/** coords is null when the browser gave no location; the API decides whether that's allowed. */
export async function checkIn(coords: AttendanceCoordinates | null) {
  return clock("/attendance/check-in", coords ?? {}, "Check-in failed");
}

export async function checkOut(coords: AttendanceCoordinates | null) {
  return clock("/attendance/check-out", coords ?? {}, "Check-out failed");
}

export async function startBreak() {
  return clock("/attendance/break/start", {}, "Couldn't start the break");
}

export async function endBreak() {
  return clock("/attendance/break/end", {}, "Couldn't end the break");
}

export async function backfillLocation(coords: AttendanceCoordinates) {
  await requireAuth();
  try {
    const result = await api.post<unknown>("/attendance/backfill-location", coords);
    revalidatePath("/attendance");
    revalidatePath("/dashboard");
    return result;
  } catch (error) {
    if (error instanceof Error && error.message.includes("404")) {
      return { success: false, skipped: true };
    }
    throw error;
  }
}

/** `day` is a calendar day (YYYY-MM-DD). Nobody may change their own status; the API also refuses future days and days before the start date. */
export async function updateAttendanceStatus(employeeId: string, day: string, status: AttendanceStatus): Promise<ClockResult> {
  await requireAuth();
  try {
    await api.patch<unknown>("/attendance/status", { employeeId, date: day, status });
  } catch (err) {
    return failure(err, "Couldn't change the attendance status");
  }
  revalidatePath("/attendance");
  return { ok: true };
}
