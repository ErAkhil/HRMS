import type { MyDashboard } from "@/lib/actions/my-dashboard";
import { MyMonthCard } from "./my-month-card";
import { MyPayHolidaysCard } from "./my-pay-holidays-card";
import { MyProfileCard } from "./my-profile-card";
import { MyRequestsCard } from "./my-requests-card";

/** The signed-in person's own profile, month, requests, pay and holidays. correctionsAvailable is the Pro check, which also covers payroll. */
export function MySummary({ me, correctionsAvailable }: Readonly<{ me: MyDashboard | null; correctionsAvailable: boolean }>) {
  if (!me) {
    return <p className="card-p text-sm text-dark-5 dark:text-dark-6">Your personal summary could not be loaded right now. Refresh the page to try again.</p>;
  }
  if (!me.profile) {
    return (
      <p className="card-p text-sm text-dark-5 dark:text-dark-6">
        This account is not linked to an employee record, so there is no personal attendance, leave or pay to show here.
      </p>
    );
  }
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
        <div className="md:col-span-2"><MyProfileCard profile={me.profile} /></div>
        <MyPayHolidaysCard payslip={me.latestPayslip} holidays={me.holidaysAhead} payrollAvailable={correctionsAvailable} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 md:gap-6">
        <div className="lg:col-span-7"><MyMonthCard month={me.month} /></div>
        <div className="lg:col-span-5">
          <MyRequestsCard upcomingLeave={me.upcomingLeave} requests={me.myRequests} tasks={me.tasks} correctionsAvailable={correctionsAvailable} />
        </div>
      </div>
    </>
  );
}
