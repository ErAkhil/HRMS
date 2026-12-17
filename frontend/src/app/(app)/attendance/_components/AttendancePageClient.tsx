"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AttendanceRecord, AttendanceStats, MyAttendanceDay } from "@/lib/actions/attendance";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { useSocket } from "@/hooks/use-socket";
import { AttendanceKpiCards } from "./KpiCards";
import { AttendanceTable } from "./AttendanceTable";
import { LiveStatusPanel } from "./LiveStatusPanel";
import { AttendanceHeatmap } from "./AttendanceHeatmap";
import { ClockActions, PunctualityFlags } from "@/components/attendance/clock-actions";
import type { IdleDay } from "@/lib/actions/idle";
import { IdleTodayCard } from "./IdleTodayCard";
import { applyAttendanceStatusChange, attendanceStatusToBucket, type AttendanceStatusChangePayload } from "@/lib/attendance-live";

interface Props {
  records: AttendanceRecord[];
  myDay: MyAttendanceDay;
  stats: AttendanceStats;
  heatmap: { day: number; pct: number }[];
  month: number;
  year: number;
  idle?: IdleDay | null;
}

export function AttendancePageClient({ records, myDay, stats: initialStats, heatmap, month, year, idle }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [stats, setStats] = useState<AttendanceStats>(initialStats);

  const onCheckIn = useCallback((data: unknown) => {
    const payload = (data ?? {}) as { status?: string };
    const incomingStatus = payload.status && attendanceStatusToBucket[payload.status] ? payload.status : "PRESENT";
    setStats((prev) => applyAttendanceStatusChange(prev, null, incomingStatus));
    router.refresh();
  }, [router]);

  const onCheckOut = useCallback((_data: unknown) => {
    router.refresh();
  }, [router]);

  const onStatusChanged = useCallback((data: unknown) => {
    const payload = (data ?? {}) as AttendanceStatusChangePayload;
    setStats((prev) => applyAttendanceStatusChange(prev, payload.previousStatus, payload.status));
  }, []);

  useSocket({
    "attendance:checkin": onCheckIn,
    "attendance:checkout": onCheckOut,
    "attendance:status-changed": onStatusChanged,
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance</h1>
          <p className="text-muted mt-0.5">Track and manage employee attendance records</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {myDay?.advanced && <Link href="/attendance/corrections" className="btn-secondary">Corrections</Link>}
            {myDay && <ClockActions day={myDay} onMessage={setToast} />}
          </div>
          {myDay?.advanced && <PunctualityFlags record={myDay.record} />}
        </div>
      </div>

      <AttendanceKpiCards stats={stats} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <AttendanceTable records={records} myStatus={myDay?.record ?? null} />
        </div>
        <div className="lg:col-span-4">
          <LiveStatusPanel stats={stats} />
          {idle && <IdleTodayCard idle={idle} />}
        </div>
      </div>

      <AttendanceHeatmap heatmap={heatmap} month={month} year={year} />

      <Toast message={toast} />
    </div>
  );
}
