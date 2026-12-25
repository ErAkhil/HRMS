import { getReportsData } from "@/lib/actions/reports";
import { orElse } from "@/lib/or-else";
import { ReportsClient } from "./_components/reports-client";

export const metadata = { title: "Reports & Analytics" };

export default async function ReportsPage() {
  const data = await getReportsData().catch(orElse(null));
  if (!data) {
    return (
      <div className="page-container">
        <h1 className="page-title">Reports & Analytics</h1>
        <div role="alert" className="card card-p border border-rose-200 bg-rose-50 text-sm text-rose-700 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-300">
          Couldn&apos;t load the workforce report. Please refresh the page in a moment.
        </div>
      </div>
    );
  }
  return <ReportsClient data={data} />;
}
