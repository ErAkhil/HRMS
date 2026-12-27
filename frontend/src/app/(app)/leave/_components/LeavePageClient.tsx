"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeaveRequestPage, SerializedLeaveBalance, SerializedLeaveRequest } from "@/lib/actions/leave";
import type { LeaveCalendarEvent } from "@/lib/actions/reports";
import type { Holiday, LeavePolicy } from "@/lib/actions/leave-settings";
import Link from "next/link";
import { Pagination } from "@/components/ui/pagination";
import { LeaveBalanceCards } from "./LeaveBalanceCards";
import { LeaveRequestsTable } from "./LeaveRequestsTable";
import { ApplyLeaveModal } from "./ApplyLeaveModal";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { LeaveViewModal } from "./LeaveViewModal";
import { LeaveCalendarTab } from "./LeaveCalendarTab";
import { leaveListHref, type LeaveTab } from "./leave-list-href";

const TABS: { tab: LeaveTab; label: string }[] = [
  { tab: "open", label: "My Requests" },
  { tab: "calendar", label: "Team Calendar" },
  { tab: "history", label: "History" },
];

const EMPTY = {
  open: {
    title: "No open requests",
    text: "Pending and upcoming leave will appear here.",
    icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  },
  history: {
    title: "No leave history yet",
    text: "Approved and rejected leave requests will appear here.",
    icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  },
};

interface LeavePageClientProps {
  tab: LeaveTab;
  balances: SerializedLeaveBalance[];
  /** One page of the tab's requests: open ones on "open", the rest on "history". */
  requests: LeaveRequestPage;
  calendarEvents: LeaveCalendarEvent[];
  calendarMonth: number;
  calendarYear: number;
  policies: LeavePolicy[];
  holidays: Holiday[];
  today: string;
}

export function LeavePageClient({ tab: activeTab, balances, requests, calendarEvents, calendarMonth, calendarYear, policies, holidays, today }: Readonly<LeavePageClientProps>) {
  const router = useRouter();
  const [isSwitching, startTransition] = useTransition();
  const { toast, setToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [viewRequest, setViewRequest] = useState<SerializedLeaveRequest | null>(null);

  const closeModal = (message?: string) => {
    setShowModal(false);
    if (message) setToast(message);
  };

  const showTab = (tab: LeaveTab) => startTransition(() => router.push(leaveListHref({ tab }), { scroll: false }));
  const empty = activeTab === "calendar" ? null : EMPTY[activeTab];

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Leave</h1>
          <p className="text-muted mt-0.5">Manage your leave requests and balances</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Link href="/leave/holidays" className="rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-3">
          Holidays
        </Link>
        <button
          onClick={() => setShowModal(true)}
          className="btn-primary flex items-center gap-1.5 w-fit"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Apply Leave
        </button>
        </div>
      </div>

      <LeaveBalanceCards balances={balances} />

      <div className="card-p" aria-busy={isSwitching}>
        <div className="flex items-center gap-1 border-b border-gray-3 dark:border-dark-3 -mx-5 px-5 mb-5">
          {TABS.map(({ tab, label }) => (
            <button
              key={tab}
              onClick={() => showTab(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`pb-3 px-4 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? "border-primary-600 text-primary-600"
                  : "border-transparent text-dark-5 hover:text-dark dark:text-dark-6 dark:hover:text-white"
              }`}
            >
              {label}
              {tab === "open" && requests.pending > 0 && (
                <span className="ml-1.5 rounded-full bg-amber-light px-1.5 py-0.5 text-[10px] font-medium text-amber-dark dark:bg-amber-dark/20 dark:text-amber">
                  {requests.pending}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeTab === "calendar" && (
          <LeaveCalendarTab
            initialEvents={calendarEvents}
            initialMonth={calendarMonth}
            initialYear={calendarYear}
            today={today}
          />
        )}

        {empty && (requests.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="h-12 w-12 rounded-xl bg-gray-2 dark:bg-dark-3 flex items-center justify-center mb-3">
              <svg className="h-6 w-6 text-dark-5 dark:text-dark-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={empty.icon} />
              </svg>
            </div>
            <p className="text-body-medium">{empty.title}</p>
            <p className="text-muted mt-1">{empty.text}</p>
          </div>
        ) : (
          <>
            <LeaveRequestsTable requests={requests.items} onView={(req) => setViewRequest(req)} />
            <Pagination
              page={requests.page}
              pageSize={requests.pageSize}
              total={requests.total}
              hrefFor={(page) => leaveListHref({ tab: activeTab, page })}
            />
          </>
        ))}
      </div>

      {showModal && <ApplyLeaveModal onClose={closeModal} policies={policies} holidays={holidays} today={today} />}

      <Toast message={toast} />

      {viewRequest && (
        <LeaveViewModal
          request={viewRequest}
          today={today}
          onClose={() => setViewRequest(null)}
        />
      )}
    </div>
  );
}
