import Link from "next/link";
import { getHrDashboardData } from "@/lib/actions/dashboard";
import { requireAuth } from "@/lib/session";
import { checkRouteAccess } from "@/lib/route-access";
import { timeOfDayGreeting } from "@/lib/greeting";
import { orElse } from "@/lib/or-else";
import { HrKpiRow } from "./_components/hr-kpi-row";
import { HrApprovals, type ApprovalRow } from "./_components/hr-approvals";
import { HrAttendanceOverviewClient, type TodayCounts } from "./_components/hr-attendance-overview-client";
import { HrPeopleSection } from "./_components/hr-people";
import { HrHiringCard, HrPayrollCard } from "./_components/hr-payroll-hiring";
import { HrThreeColumns } from "./_components/hr-three-columns";
import { HrHeadcountAttrition, type QuickLink } from "./_components/hr-headcount-attrition";
import { plural } from "./_components/hr-card";

export const metadata = { title: "Company Dashboard | Monja" };

const pill = "rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white";
const headerButton = "rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/20";

export default async function HRDashboardPage() {
  const [user, data] = await Promise.all([requireAuth(), getHrDashboardData().catch(orElse(null))]);
  // Links and sections follow the same role and plan rules as the sidebar, so nothing leads to an upgrade wall.
  const allowed = (path: string) => (checkRouteAccess(path, user.role, user.plan) === "allowed" ? path : null);
  const href = {
    employees: allowed("/employees"),
    departments: allowed("/employees/departments"),
    offboarding: allowed("/onboarding/offboarding"),
    corrections: allowed("/attendance/corrections"),
    claims: allowed("/payroll/reimbursements"),
    reviews: allowed("/performance/reviews"),
    payroll: allowed("/payroll"),
    recruitment: allowed("/recruitment"),
    onboarding: allowed("/onboarding"),
  };

  const headcount = data?.people?.active ?? data?.headcount ?? 0;
  const pendingLeaveCount = data?.approvals?.leave ?? data?.pendingLeaveCount ?? 0;
  const pendingReviewsCount = data?.approvals?.reviews ?? data?.pendingReviewsCount ?? 0;
  const hiring = data?.hiring;
  const openJobsCount = hiring?.openJobs ?? data?.openJobsCount ?? 0;

  const approvalRows: ApprovalRow[] = [
    { key: "leave", label: "Leave", count: pendingLeaveCount, href: "/leave/approvals", tone: "amber" },
  ];
  if (data?.approvals && href.corrections) {
    approvalRows.push({ key: "corrections", label: "Corrections", count: data.approvals.corrections, href: href.corrections, tone: "sky" });
  }
  if (data?.approvals && href.claims) {
    approvalRows.push({ key: "claims", label: "Claims", count: data.approvals.claims, href: href.claims, tone: "emerald" });
  }
  approvalRows.push({ key: "reviews", label: "Reviews", count: pendingReviewsCount, href: href.reviews, tone: "primary" });
  const approvalsTotal = approvalRows.reduce((sum, r) => sum + r.count, 0);

  const today = data?.today;
  const todayCounts: TodayCounts = today
    ? {
        present: today.present, late: today.late, remote: today.remote, onDuty: today.onDuty,
        halfDay: today.halfDay, onLeave: today.onLeave, absent: today.absent, notClockedIn: today.notClockedIn,
      }
    : { ...(data?.attendance ?? { present: 0, late: 0, onLeave: 0, remote: 0 }) };

  const quickLinks: QuickLink[] = [
    { label: "Employee directory", href: href.employees },
    { label: "Leave approvals", href: "/leave/approvals" },
    { label: "Attendance reports", href: allowed("/attendance/reports") },
    { label: "Payroll", href: href.payroll },
    { label: "Recruitment pipeline", href: href.recruitment },
    { label: "Performance reviews", href: href.reviews },
    { label: "Reports", href: allowed("/reports") },
  ].filter((l): l is QuickLink => l.href !== null);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const todayStr = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const payroll = data?.payroll;
  const payrollPending = payroll && payroll.status !== "PROCESSED" && href.payroll;

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 p-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-3">
            <div>
              <h1 className="text-xl font-bold text-white">{timeOfDayGreeting(now)}, {data?.userName ?? "there"} 👋</h1>
              <p className="mt-0.5 text-sm text-white/70">{dateStr} · Company Dashboard</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {href.employees && <Link href="/employees?add=1" className={headerButton}>Add Employee</Link>}
              {href.payroll && <Link href={href.payroll} className={headerButton}>Run Payroll</Link>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 md:max-w-sm md:justify-end">
            {pendingLeaveCount > 0 && <span className={pill}>{plural(pendingLeaveCount, "pending leave")}</span>}
            {href.recruitment && openJobsCount > 0 && <span className={pill}>{plural(openJobsCount, "open position")}</span>}
            {pendingReviewsCount > 0 && <span className={pill}>{plural(pendingReviewsCount, "pending review")}</span>}
            {payrollPending && <span className={pill}>Payroll not processed this month</span>}
          </div>
        </div>
      </div>

      {data === null && (
        <p className="rounded-xl bg-amber-light px-4 py-3 text-sm text-amber-dark dark:bg-amber-dark/20 dark:text-amber">
          Company figures could not be loaded right now. Refresh the page to try again.
        </p>
      )}

      <HrKpiRow headcount={headcount} people={data?.people} approvalsTotal={approvalsTotal} employeesHref={href.employees} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
        <div className="lg:col-span-7">
          <HrApprovals rows={approvalRows} leaveItems={data?.pendingLeaveItems ?? []} leaveTotal={pendingLeaveCount} />
        </div>
        <div className="lg:col-span-5">
          <HrAttendanceOverviewClient
            counts={todayCounts}
            isWorkingDay={today?.isWorkingDay ?? true}
            headcount={headcount}
            todayStr={todayStr}
          />
        </div>
      </div>

      {data?.people && (
        <HrPeopleSection
          people={data.people}
          anniversaries={data.anniversaries}
          employeesHref={href.employees}
          offboardingHref={href.offboarding}
        />
      )}

      {((payroll && href.payroll) || (hiring && href.recruitment)) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {payroll && href.payroll && <HrPayrollCard payroll={payroll} href={href.payroll} />}
          {hiring && href.recruitment && <HrHiringCard hiring={hiring} href={href.recruitment} />}
        </div>
      )}

      <HrThreeColumns
        jobPostings={href.recruitment ? (data?.jobPostings ?? []) : null}
        onboarding={href.onboarding ? (data?.onboarding ?? []) : null}
        openJobsTotal={openJobsCount}
      />

      <HrHeadcountAttrition
        headcount={headcount}
        deptHeadcount={data?.deptHeadcount ?? []}
        departmentsHref={href.departments}
        quickLinks={quickLinks}
      />
    </div>
  );
}
