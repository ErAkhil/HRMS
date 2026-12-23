"use client";

import { useCallback } from "react";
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
import { ShiftTimeline } from "@/components/attendance/shift-timeline";
import type { IdleDay } from "@/lib/actions/idle";
import { IdleTodayCard } from "./IdleTodayCard";

interface Props {
  records: AttendanceRecord[];
  myDay: MyAttendanceDay;
  stats: AttendanceStats;
  heatmap: { day: number; pct: number }[];
  month: number;
  year: number;
  idle?: IdleDay | null;
}

export function AttendancePageClient({ records, myDay, stats, heatmap, month, year, idle }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const refresh = useCallback(() => router.refresh(), [router]);

  // A check-in also sends "attendance:status-changed", so listening to both would refresh twice.
  useSocket({
    "attendance:checkout": refresh,
    "attendance:status-changed": refresh,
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

      {myDay?.record?.checkIn && (
        <div className="card card-p">
          <h2 className="section-title">My day</h2>
          <ShiftTimeline day={myDay} className="mt-3" />
        </div>
      )}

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
