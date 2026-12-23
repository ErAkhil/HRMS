import { getAnalyticsData } from "@/lib/actions/reports";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Advanced Analytics" };

type HireAttritionPoint = { month: string; hires: number; attrition: number };
type DepartmentStat = { dept: string; headcount: number; openRoles: number };

const EMPTY_ANALYTICS = {
  hireAttrition: [] as HireAttritionPoint[],
  deptStats: [] as DepartmentStat[],
};

function PageIntro() {
  return (
    <div>
      <h1 className="text-xl font-bold text-dark dark:text-white">Advanced Analytics</h1>
      <p className="mt-0.5 text-xs text-dark-5 dark:text-dark-6">Deep-dive workforce insights</p>
    </div>
  );
}

function HireAttritionCard({ hireAttrition }: Readonly<{ hireAttrition: HireAttritionPoint[] }>) {
  const maxBar = Math.max(...hireAttrition.map((d) => Math.max(d.hires, d.attrition)), 1);

  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <h2 className="text-sm font-semibold text-dark dark:text-white mb-4">Hire vs Attrition (Last 6 Months)</h2>
      {hireAttrition.length === 0 ? (
        <p className="py-8 text-center text-xs text-dark-5 dark:text-dark-6">No hire/attrition data available.</p>
      ) : (
        <>
          <div className="flex items-end gap-4 h-40 px-2">
            {hireAttrition.map((item) => (
              <div key={item.month} className="flex-1 flex flex-col items-center gap-1">
                <div className="flex items-end gap-0.5 h-28">
                  <div className="w-5 rounded-t bg-primary-500 transition-all" style={{ height: `${(item.hires / maxBar) * 100}%` }} title={`Hires: ${item.hires}`} />
                  <div className="w-5 rounded-t bg-rose-400 transition-all" style={{ height: `${(item.attrition / maxBar) * 100}%` }} title={`Attrition: ${item.attrition}`} />
                </div>
                <span className="text-xs text-dark-5 dark:text-dark-6">{item.month}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-4 mt-3">
            <div className="flex items-center gap-1.5">
              <div className="h-2.5 w-5 rounded-sm bg-primary-500" />
              <span className="text-xs text-dark-5 dark:text-dark-6">Hires</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-2.5 w-5 rounded-sm bg-rose-400" />
              <span className="text-xs text-dark-5 dark:text-dark-6">Attrition</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DepartmentStatsCard({ deptStats }: Readonly<{ deptStats: DepartmentStat[] }>) {
  return (
    <div className="rounded-xl bg-white shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <div className="border-b border-gray-3 dark:border-dark-3 px-5 py-4">
        <h2 className="text-sm font-semibold text-dark dark:text-white">Department Headcount & Open Roles</h2>
      </div>
      {deptStats.length === 0 ? (
        <p className="py-8 text-center text-xs text-dark-5 dark:text-dark-6">No department data available.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-1 dark:bg-dark-3">
                <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Department</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Headcount</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Open Roles</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6">Vacancy Rate</th>
              </tr>
            </thead>
            <tbody>
              {deptStats.map((row) => {
                const vacancyRate = row.headcount > 0 ? ((row.openRoles / (row.headcount + row.openRoles)) * 100).toFixed(0) : "0";
                return (
                  <tr key={row.dept} className="border-b border-gray-3 last:border-0 dark:border-dark-3 hover:bg-gray-1 dark:hover:bg-dark-3">
                    <td className="px-5 py-3.5 font-medium text-dark dark:text-white">{row.dept}</td>
                    <td className="px-5 py-3.5 font-semibold text-dark dark:text-white">{row.headcount}</td>
                    <td className="px-5 py-3.5">
                      <span className={`font-semibold ${row.openRoles > 0 ? "text-amber-500" : "text-emerald-500"}`}>{row.openRoles}</span>
                    </td>
                    <td className="px-5 py-3.5 text-dark-5 dark:text-dark-6">{vacancyRate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default async function AdvancedAnalyticsPage() {
  const { hireAttrition, deptStats } = await getAnalyticsData().catch(orElse(EMPTY_ANALYTICS));

  return (
    <div className="space-y-5">
      <PageIntro />
      <HireAttritionCard hireAttrition={hireAttrition} />
      <DepartmentStatsCard deptStats={deptStats} />
    </div>
  );
}
