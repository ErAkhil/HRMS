import { cn } from "@/lib/utils";

type Plan = "BASIC" | "PRO" | "PRO_PLUS" | "PRO_MAX";

const FEATURES: { label: string; basic: boolean | string; pro: boolean | string; pro_plus: boolean | string; pro_max: boolean | string }[] = [
  { label: "Employees", basic: "Up to 10", pro: "Up to 100", pro_plus: "Up to 500", pro_max: "Unlimited" },
  // Core
  { label: "Employee Directory", basic: true, pro: true, pro_plus: true, pro_max: true },
  { label: "Org Chart", basic: true, pro: true, pro_plus: true, pro_max: true },
  { label: "Attendance Tracking", basic: true, pro: true, pro_plus: true, pro_max: true },
  { label: "Leave Management", basic: true, pro: true, pro_plus: true, pro_max: true },
  { label: "Calendar", basic: true, pro: true, pro_plus: true, pro_max: true },
  // Pro
  { label: "Payroll & Payslips", basic: false, pro: true, pro_plus: true, pro_max: true },
  { label: "Reimbursements", basic: false, pro: true, pro_plus: true, pro_max: true },
  { label: "Tasks & Projects", basic: false, pro: true, pro_plus: true, pro_max: true },
  { label: "Kanban Board", basic: false, pro: true, pro_plus: true, pro_max: true },
  { label: "Performance KPIs", basic: false, pro: true, pro_plus: true, pro_max: true },
  { label: "Performance Reviews", basic: false, pro: true, pro_plus: true, pro_max: true },
  // Pro+
  { label: "Recruitment Pipeline", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Job Postings", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Learning & Courses", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Certifications", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Workforce Reports", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Payroll Analytics", basic: false, pro: false, pro_plus: true, pro_max: true },
  { label: "Performance Analytics", basic: false, pro: false, pro_plus: true, pro_max: true },
  // Pro Max
  { label: "Collaboration Channels", basic: false, pro: false, pro_plus: false, pro_max: true },
  { label: "Direct Messages", basic: false, pro: false, pro_plus: false, pro_max: true },
  { label: "Video Meetings", basic: false, pro: false, pro_plus: false, pro_max: true },
  { label: "Onboarding Workflows", basic: false, pro: false, pro_plus: false, pro_max: true },
  { label: "Offboarding", basic: false, pro: false, pro_plus: false, pro_max: true },
  { label: "AI Assistant", basic: false, pro: false, pro_plus: false, pro_max: true },
];

function CheckIcon() {
  return (
    <svg className="h-4 w-4 text-emerald-500" viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg className="h-4 w-4 text-gray-300 dark:text-dark-4" viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
    </svg>
  );
}

export function FeatureTable({ plans, currentPlan }: Readonly<{ plans: { id: Plan; name: string }[]; currentPlan: Plan }>) {
  return (
    <div className="rounded-2xl bg-white shadow-card dark:bg-dark-2 dark:border dark:border-dark-3 overflow-hidden">
      <div className="p-5 border-b border-gray-2 dark:border-dark-3">
        <h2 className="font-semibold text-dark dark:text-white">Feature Comparison</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-2 dark:border-dark-3 bg-gray-1 dark:bg-dark-3/50">
              <th className="px-5 py-3 text-left text-xs font-semibold text-dark-5 dark:text-dark-6 w-1/3">Feature</th>
              {plans.map((p) => (
                <th
                  key={p.id}
                  className={cn(
                    "px-4 py-3 text-center text-xs font-semibold",
                    p.id === currentPlan ? "text-primary-600 dark:text-primary-400" : "text-dark-5 dark:text-dark-6",
                  )}
                >
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((feat, i) => {
              const vals = [feat.basic, feat.pro, feat.pro_plus, feat.pro_max];
              return (
                <tr
                  key={feat.label}
                  className={cn(
                    "border-b border-gray-2 dark:border-dark-3 last:border-0",
                    i % 2 === 0 ? "bg-white dark:bg-dark-2" : "bg-gray-1/50 dark:bg-dark-3/20",
                  )}
                >
                  <td className="px-5 py-3 text-sm text-dark dark:text-white">{feat.label}</td>
                  {vals.map((v, idx) => (
                    <td key={idx} className="px-4 py-3 text-center">
                      {typeof v === "string" ? (
                        <span className="text-xs text-dark-5 dark:text-dark-6">{v}</span>
                      ) : v ? (
                        <div className="flex justify-center"><CheckIcon /></div>
                      ) : (
                        <div className="flex justify-center"><CrossIcon /></div>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
