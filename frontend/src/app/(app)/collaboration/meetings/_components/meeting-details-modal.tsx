"use client";

import type { SerializedMeeting } from "@/lib/actions/meetings";
import { webLink } from "./web-link";

interface Props {
  meeting: SerializedMeeting;
  onClose: () => void;
}

function statusOf(meeting: SerializedMeeting) {
  if (meeting.isLive) return "Live now";
  return meeting.isPast ? "Ended" : "Upcoming";
}

const fmtTime = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-dark-5 dark:text-dark-6">{label}</dt>
      <dd className="min-w-0 break-words text-dark dark:text-white">{children}</dd>
    </div>
  );
}

export function MeetingDetailsModal({ meeting, onClose }: Readonly<Props>) {
  const start = new Date(meeting.scheduledAt);
  const end = new Date(start.getTime() + meeting.durationMins * 60_000);

  return (
    <div className="modal-overlay">
      <div className="modal-panel max-w-lg p-6" role="dialog" aria-label={meeting.title}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="section-title break-words">{meeting.title}</h3>
            <p className="text-muted">{meeting.type} · {statusOf(meeting)}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-dark-5 hover:text-dark dark:text-dark-6">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <dl className="space-y-3 text-sm">
          <Row label="When">
            {start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })},{" "}
            {fmtTime(start)} – {fmtTime(end)}
          </Row>
          <Row label="Platform">{meeting.platform}</Row>
          <Row label="Link">
            {webLink(meeting.meetingUrl) ? (
              <a href={webLink(meeting.meetingUrl) ?? undefined} target="_blank" rel="noopener noreferrer" className="break-all text-primary-600 hover:text-primary-700">
                {meeting.meetingUrl}
              </a>
            ) : meeting.meetingUrl ? (
              <span className="break-all text-dark-5 dark:text-dark-6">{meeting.meetingUrl} (not a web address)</span>
            ) : (
              <span className="text-dark-5 dark:text-dark-6">No link added</span>
            )}
          </Row>
          <Row label="Agenda"><span className="whitespace-pre-wrap">{meeting.agenda || "—"}</span></Row>
          <Row label="Participants">
            {meeting.participants.length === 0 ? "—" : meeting.participants.map((p) => p.name).join(", ")}
          </Row>
        </dl>

        <div className="mt-6 flex justify-end">
          <button onClick={onClose} className="btn-secondary">Close</button>
        </div>
      </div>
    </div>
  );
}
