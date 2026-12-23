"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useSocket } from "@/hooks/use-socket";
import { applyAttendanceStatusChange, type AttendanceBucket, type AttendanceStatusChangePayload } from "@/lib/attendance-live";
import { HrCard } from "./hr-card";

export type TodayCounts = Partial<Record<AttendanceBucket | "notClockedIn", number>>;

type Props = Readonly<{
  counts: TodayCounts;
  isWorkingDay: boolean;
  headcount: number;
  todayStr: string;
}>;

const ROWS: { key: keyof TodayCounts; label: string; bar: string }[] = [
  { key: "present", label: "Present", bar: "bg-emerald-500" },
  { key: "late", label: "Late", bar: "bg-amber-500" },
  { key: "remote", label: "Remote", bar: "bg-primary-500" },
  { key: "onDuty", label: "On duty", bar: "bg-sky-500" },
  { key: "halfDay", label: "Half day", bar: "bg-violet-500" },
  { key: "onLeave", label: "On leave", bar: "bg-amber-300" },
  { key: "absent", label: "Absent", bar: "bg-rose-500" },
  { key: "notClockedIn", label: "Not clocked in", bar: "bg-gray-5" },
];

export function HrAttendanceOverviewClient({ counts, isWorkingDay, headcount, todayStr }: Props) {
  const [live, setLive] = useState(counts);

  const onStatusChanged = useCallback((data: unknown) => {
    const payload = (data ?? {}) as AttendanceStatusChangePayload;
    setLive((prev) => {
      const next = applyAttendanceStatusChange(prev, payload.previousStatus, payload.status);
      // A first record today means one fewer person still to clock in.
      if (!payload.previousStatus && payload.status && typeof next.notClockedIn === "number") {
        return { ...next, notClockedIn: Math.max(0, next.notClockedIn - 1) };
      }
      return next;
    });
  }, []);

  useSocket({ "attendance:status-changed": onStatusChanged });

  const rows = ROWS.filter((r) => typeof live[r.key] === "number" && !(r.key === "notClockedIn" && !isWorkingDay));

  return (
    <HrCard title="Attendance Today" aside={<span className="ml-auto text-xs text-dark-5 dark:text-dark-6">{todayStr}</span>}>
      {!isWorkingDay && (
        <p className="mb-3 rounded-lg bg-gray-1 px-3 py-2 text-xs font-medium text-dark-5 dark:bg-dark-3/40 dark:text-dark-6">
          Not a working day. Only people who clocked in anyway are counted.
        </p>
      )}
      <div className="mb-4 space-y-2">
        {rows.map((row) => {
          const count = live[row.key] ?? 0;
          return (
            <div key={row.key} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-xs text-dark-5 dark:text-dark-6">{row.label}</span>
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${row.bar}`}
                  style={{ width: headcount > 0 ? `${Math.min(100, (count / headcount) * 100).toFixed(1)}%` : "0%" }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-xs font-semibold text-dark dark:text-white">{count}</span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-3 pt-3 dark:border-dark-3">
        <Link href="/attendance" className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400">
          Attendance overview →
        </Link>
        <Link href="/leave/calendar" className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400">
          Leave calendar →
        </Link>
      </div>
    </HrCard>
  );
}
