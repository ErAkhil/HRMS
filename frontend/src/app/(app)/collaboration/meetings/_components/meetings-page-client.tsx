"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { MeetingCard } from "./meeting-card";
import { ScheduleMeetingModal } from "./schedule-meeting-modal";
import { MeetingDetailsModal } from "./meeting-details-modal";
import { Pagination } from "@/components/ui/pagination";
import type { MeetingEmployee, MeetingPage, MeetingTab, SerializedMeeting } from "@/lib/actions/meetings";
import { LiveBanner } from "./live-banner";
import { MeetingTabs } from "./meeting-tabs";
import { meetingListHref } from "./meeting-list-href";
import { webLink } from "./web-link";

function formatScheduledAt(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const meetingDay = new Date(d);
  meetingDay.setHours(0, 0, 0, 0);

  let dateLabel: string;
  if (meetingDay.getTime() === today.getTime()) dateLabel = "Today";
  else if (meetingDay.getTime() === tomorrow.getTime()) dateLabel = "Tomorrow";
  else dateLabel = d.toLocaleDateString("en-US", {
    month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  });

  const timeLabel = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return { dateLabel, timeLabel };
}

function durationLabel(mins: number) {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

interface Props {
  data: MeetingPage;
  when: MeetingTab;
  live: MeetingPage;
  employees: MeetingEmployee[];
  openSchedule: boolean;
}

export function MeetingsPageClient({ data, when, live, employees, openSchedule }: Readonly<Props>) {
  const router = useRouter();
  const [showScheduleModal, setShowScheduleModal] = useState(openSchedule);
  const [selected, setSelected] = useState<SerializedMeeting | null>(null);
  const { toast, setToast } = useToast();

  function join(meeting: SerializedMeeting, missing: string) {
    const url = webLink(meeting.meetingUrl);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    else setToast(meeting.meetingUrl ? "This meeting link is not a web address, so it was not opened" : missing);
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Meetings</h1>
          <p className="text-muted">Schedule, join, and manage your meetings</p>
        </div>
        <button onClick={() => setShowScheduleModal(true)} className="btn-primary">+ Schedule Meeting</button>
      </div>

      <LiveBanner
        meetings={live.items}
        total={live.counts.live}
        onJoin={(m) => join(m, "No meeting link available — ask the organizer to add one")}
      />

      <MeetingTabs when={when} counts={data.counts} />

      {data.items.length === 0 ? (
        <div className="card-p p-10 text-center">
          <p className="text-muted">No {when} meetings.</p>
          {when === "upcoming" && (
            <button onClick={() => setShowScheduleModal(true)} className="mt-3 btn-primary">Schedule a Meeting</button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((meeting) => {
            const { dateLabel, timeLabel } = formatScheduledAt(meeting.scheduledAt);
            return (
              <MeetingCard
                key={meeting.id}
                meeting={meeting}
                dateLabel={dateLabel}
                timeLabel={timeLabel}
                durationLabel={durationLabel(meeting.durationMins)}
                onJoin={() => join(meeting, "No meeting link — add one when scheduling")}
                onDetails={() => setSelected(meeting)}
              />
            );
          })}
        </div>
      )}

      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => meetingListHref({ when, page })} />

      {showScheduleModal && (
        <ScheduleMeetingModal
          employees={employees}
          onClose={() => setShowScheduleModal(false)}
          onSchedule={() => {
            setShowScheduleModal(false);
            setToast("Meeting scheduled successfully!");
            router.refresh();
          }}
        />
      )}

      {selected && <MeetingDetailsModal meeting={selected} onClose={() => setSelected(null)} />}

      <Toast message={toast} />
    </div>
  );
}
