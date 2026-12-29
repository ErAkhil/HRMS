import { hasPlanAccess, requireAuth } from "@/lib/session";
import { getMyLeaveBalances } from "@/lib/actions/leave";
import { getMyAttendanceDay } from "@/lib/actions/attendance";
import { getUpcomingCelebrations } from "@/lib/actions/celebrations";
import { getNotifications } from "@/lib/actions/notifications";
import { getCalendarData } from "@/lib/actions/reports";
import { getChannels } from "@/lib/actions/collaboration";
import { getMeetings } from "@/lib/actions/meetings";
import { getSetupProgress } from "@/lib/actions/setup";
import { getPlanSeats } from "@/lib/actions/plan";
import { getMyDashboard } from "@/lib/actions/my-dashboard";
import { AIInsightsCard } from "../(home)/_components/ai-insights-card";
import { AttendanceWidget } from "../(home)/_components/attendance-widget";
import { BirthdayStrip } from "../(home)/_components/birthday-strip";
import { CalendarPreview } from "../(home)/_components/calendar-preview";
import { CollaborationPreview } from "../(home)/_components/collaboration-preview";
import { GreetingHeader } from "../(home)/_components/greeting-header";
import { MySummary } from "../(home)/_components/my-summary";
import { LeaveBalanceCard } from "../(home)/_components/leave-balance-card";
import { QuickActionsGrid } from "../(home)/_components/quick-actions-grid";
import { TeamActivityFeed } from "../(home)/_components/team-activity-feed";
import { orElse } from "@/lib/or-else";
import { GetStartedPanel } from "./_components/get-started-panel";
import { SeatsCard } from "./_components/seats-card";

const LIVE_SHOWN = 2;

export default async function EmployeeDashboard() {
  const user = await requireAuth();
  const now = new Date();
  const isAdmin = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  // Channels, meetings and the AI assistant are Pro Max features.
  const proMax = hasPlanAccess(user.plan, "PRO_MAX");
  const [me, leaveBalances, rawAttendance, celebrations, notifications, calendarData, channels, live, setup, seats] = await Promise.all([
    getMyDashboard().catch(orElse(null)),
    getMyLeaveBalances().catch(orElse([])),
    getMyAttendanceDay().catch(orElse(null)),
    getUpcomingCelebrations().catch(orElse([])),
    getNotifications().catch(orElse([])),
    getCalendarData(now.getMonth(), now.getFullYear()).catch(orElse({ leaveEvents: [], taskEvents: [] })),
    proMax ? getChannels().catch(orElse([])) : [],
    proMax ? getMeetings({ when: "live", pageSize: LIVE_SHOWN }).catch(orElse(null)) : null,
    isAdmin ? getSetupProgress() : null,
    isAdmin ? getPlanSeats() : null,
  ]);

  const showSetup = !!setup && setup.doneCount < setup.total;

  return (
    <div className="space-y-4 md:space-y-6">
      <GreetingHeader />
      {(showSetup || seats) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
          {showSetup && <div className="md:col-span-2"><GetStartedPanel progress={setup} /></div>}
          {seats && <div className={showSetup ? "" : "md:col-span-3"}><SeatsCard seats={seats} /></div>}
        </div>
      )}
      <MySummary me={me} correctionsAvailable={hasPlanAccess(user.plan, "PRO")} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
        <AttendanceWidget day={rawAttendance} />
        <LeaveBalanceCard balances={leaveBalances} />
        <AIInsightsCard canAskAi={proMax} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-6">
        <div className="md:col-span-3">
          <QuickActionsGrid />
        </div>
        <div className="md:col-span-5">
          <TeamActivityFeed notifications={notifications} />
        </div>
        <div className="md:col-span-4">
          <CalendarPreview calendarData={calendarData} />
        </div>
      </div>
      {proMax && <CollaborationPreview channels={channels} liveMeetings={live?.items ?? []} liveCount={live?.counts.live ?? 0} />}
      <BirthdayStrip celebrations={celebrations} canMessage={proMax} />
    </div>
  );
}
