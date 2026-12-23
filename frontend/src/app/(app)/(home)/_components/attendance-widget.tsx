"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { backfillLocation, type MyAttendanceDay } from "@/lib/actions/attendance";
import { AttendanceStatusBadge, WeeklyMiniChart, getAttendanceState } from "./attendance-widget-parts";
import { tryAttendanceCoordinates } from "@/lib/attendance-geolocation";
import { LocationName } from "@/components/location/location-name";
import { ClockActions, PunctualityFlags } from "@/components/attendance/clock-actions";
import { ShiftTimeline } from "@/components/attendance/shift-timeline";
import { useSocket } from "@/hooks/use-socket";

interface Props {
  day: MyAttendanceDay;
}

function formatTime(date: string | null | undefined): string {
  if (!date) return "—";
  return new Date(date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatClock(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

/** Clocked span minus breaks, live while the session is open. */
function formatWorked(record: NonNullable<MyAttendanceDay>["record"]): string {
  if (!record?.checkIn) return "0h 0m";
  const end = record.checkOut ? new Date(record.checkOut) : new Date();
  const openBreak = record.breakStartedAt ? Date.now() - new Date(record.breakStartedAt).getTime() : 0;
  const ms = Math.max(0, end.getTime() - new Date(record.checkIn).getTime() - record.breakMinutes * 60_000 - openBreak);
  return `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
}

export function AttendanceWidget({ day }: Readonly<Props>) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const record = day?.record ?? null;
  const isClockedIn = !!record?.checkIn && !record.checkOut;
  const isCheckedOut = !!record?.checkOut;
  const hasRecord = isClockedIn || isCheckedOut;

  useEffect(() => {
    if (!record?.checkIn || record.checkInLatitude !== null) return;
    let cancelled = false;
    void (async () => {
      const coords = await tryAttendanceCoordinates();
      if (!coords || cancelled) return;
      await backfillLocation(coords).catch(() => undefined);
      if (!cancelled) router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [record?.checkIn, record?.checkInLatitude, router]);

  useSocket({
    "attendance:checkin": () => router.refresh(),
    "attendance:checkout": () => router.refresh(),
    "attendance:status-changed": () => router.refresh(),
  });

  return (
    <div className="flex h-full flex-col card-p">
      <div className="flex items-center justify-between">
        <h3 className="section-title">Attendance</h3>
        <AttendanceStatusBadge state={getAttendanceState(isClockedIn, isCheckedOut)} />
      </div>

      {day && (
        <div className="mt-3 rounded-lg bg-gray-2 px-3 py-2 dark:bg-dark-3">
          <p className="text-muted">{day.workingDay ? "Today's Shift" : "Day off"}{day.leave.halfOff ? " · half day on leave" : ""}</p>
          <p className="text-body-medium font-semibold">{formatClock(day.schedule.start)} – {formatClock(day.schedule.end)}</p>
        </div>
      )}

      {message && <p role="status" className="mt-2 text-xs text-dark-5 dark:text-dark-6">{message}</p>}

      <div className="mt-4 space-y-1">
        <p className="text-muted">{hasRecord ? "Clocked in at" : "Not clocked in"}</p>
        <p className="text-body font-bold">{formatTime(record?.checkIn)}</p>
        {hasRecord && (
          <>
            <p className="text-muted">
              Worked: <span className="font-medium text-dark dark:text-white">{formatWorked(record)}</span>
              {record?.breakMinutes ? <span> · breaks {record.breakMinutes} min</span> : null}
              {record?.breakStartedAt && !isCheckedOut ? <span className="text-amber-dark"> · on a break</span> : null}
            </p>
            <p className="text-muted">
              Location: <span className="font-medium text-dark dark:text-white"><LocationName latitude={record?.checkInLatitude} longitude={record?.checkInLongitude} /></span>
            </p>
          </>
        )}
        {day?.advanced && <PunctualityFlags record={record} />}
      </div>

      {day && hasRecord && <ShiftTimeline day={day} className="mt-3" />}

      {day && (
        <div className="mt-3">
          <ClockActions day={day} onMessage={setMessage} compact />
        </div>
      )}

      <WeeklyMiniChart isActive={hasRecord} />
    </div>
  );
}
