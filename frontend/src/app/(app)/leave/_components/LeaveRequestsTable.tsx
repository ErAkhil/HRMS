import type { SerializedLeaveRequest } from "@/lib/actions/leave";
import { formatDays, formatLeaveDate, halfDayText, leaveTypeBadge, leaveTypeLabel } from "@/lib/leave-format";

interface LeaveRequestsTableProps {
  requests: SerializedLeaveRequest[];
  onView?: (req: SerializedLeaveRequest) => void;
}

type DisplayStatus = "Approved" | "Pending" | "Rejected" | "Cancelled";

const statusBadge: Record<DisplayStatus, string> = {
  Approved: "rounded-full bg-emerald-light px-2.5 py-0.5 text-xs font-medium text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  Pending: "rounded-full bg-amber-light px-2.5 py-0.5 text-xs font-medium text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  Rejected: "rounded-full bg-rose-light px-2.5 py-0.5 text-xs font-medium text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
  Cancelled: "rounded-full bg-gray-2 px-2.5 py-0.5 text-xs font-medium text-dark-5 dark:bg-dark-3 dark:text-dark-6",
};

function mapStatus(status: string): DisplayStatus {
  if (status === "APPROVED") return "Approved";
  if (status === "REJECTED") return "Rejected";
  if (status === "CANCELLED") return "Cancelled";
  return "Pending";
}

export function LeaveRequestsTable({ requests, onView }: Readonly<LeaveRequestsTableProps>) {
  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm font-medium text-dark dark:text-white">No leave requests found</p>
        <p className="text-xs text-dark-5 dark:text-dark-6 mt-1">Apply for leave using the button above.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-3 dark:border-dark-3">
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Type</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">From</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">To</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Days</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Status</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Applied On</th>
            <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Action</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((req) => {
            const half = halfDayText(req);
            const displayStatus = mapStatus(req.status);
            return (
              <tr key={req.id} className="border-b border-gray-3 last:border-0 hover:bg-gray-1 dark:border-dark-3 dark:hover:bg-dark-3">
                <td className="px-5 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${leaveTypeBadge(req.leaveType)}`}>
                    {leaveTypeLabel(req.leaveType)}
                  </span>
                </td>
                <td className="px-5 py-3 text-sm text-dark dark:text-white">{formatLeaveDate(req.startDate)}</td>
                <td className="px-5 py-3 text-sm text-dark dark:text-white">{half ?? formatLeaveDate(req.endDate)}</td>
                <td className="px-5 py-3">
                  <span className="text-sm font-semibold text-dark dark:text-white">{formatDays(req.days)}</span>
                </td>
                <td className="px-5 py-3">
                  <span className={statusBadge[displayStatus]}>{displayStatus}</span>
                </td>
                <td className="px-5 py-3 text-sm text-dark-5 dark:text-dark-6">{formatLeaveDate(req.createdAt)}</td>
                <td className="px-5 py-3">
                  {displayStatus === "Pending" ? (
                    <button
                      onClick={() => onView?.(req)}
                      className="rounded-lg border border-gray-3 px-3 py-1.5 text-xs font-medium text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      onClick={() => onView?.(req)}
                      className="rounded-lg border border-gray-3 px-3 py-1.5 text-xs font-medium text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
                    >
                      View
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
