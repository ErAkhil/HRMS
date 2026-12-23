/** One list for the landing and pricing pages, matching what each plan unlocks in the app menu. */
export type MarketingPlan = {
  name: string;
  price: string;
  desc: string;
  features: string[];
  notIncluded: string[];
  cta: string;
  href: string;
  highlight: boolean;
};

export const PLANS: MarketingPlan[] = [
  {
    name: "Basic",
    price: "Free",
    desc: "Everyday HR for small teams getting started.",
    features: [
      "Up to 10 employees",
      "Employee directory, departments & org chart",
      "Attendance clock-in & work schedules",
      "Leave, holidays & leave policies",
      "Manager approvals for leave",
      "Company announcements with policy sign-off",
      "Audit log & Google sign-in",
    ],
    notIncluded: ["Payroll & payslips", "Performance reviews", "Recruitment", "AI assistant"],
    cta: "Start Free",
    href: "/register/company",
    highlight: false,
  },
  {
    name: "Pro",
    price: "₹2,499",
    desc: "Payroll and performance for growing teams.",
    features: [
      "Up to 100 employees",
      "Everything in Basic",
      "Payroll, payslips & reimbursements",
      "Performance reviews & goals",
      "Tasks, projects, Kanban & timesheets",
      "Employee documents & HR letters",
      "HR helpdesk tickets",
      "Recognition & pulse surveys",
      "Approval chains & leave handover",
      "Attendance corrections & comp-off",
      "Email support, reply within 1 business day",
    ],
    notIncluded: ["Recruitment", "Learning & certifications", "Workforce reports", "AI assistant"],
    cta: "Get Pro",
    href: "/register/company",
    highlight: false,
  },
  {
    name: "Pro+",
    price: "₹4,999",
    desc: "Hiring, learning and reports for teams scaling fast.",
    features: [
      "Up to 500 employees",
      "Everything in Pro",
      "Recruitment pipeline",
      "Company asset tracking",
      "Learning & certifications",
      "Workforce & payroll reports",
      "Performance analytics",
      "Activity log & payroll CSV export",
    ],
    notIncluded: ["AI assistant", "Team chat & meetings", "Onboarding & offboarding"],
    cta: "Get Pro+",
    href: "/register/company",
    highlight: true,
  },
  {
    name: "Pro Max",
    price: "₹8,999",
    desc: "The complete platform for larger organizations.",
    features: [
      "Unlimited employees",
      "Everything in Pro+",
      "AI assistant for your HR data",
      "Team chat, calls & meetings",
      "Onboarding & offboarding checklists",
      "Idle tracking (optional)",
    ],
    notIncluded: [],
    cta: "Contact Sales",
    href: "/contact",
    highlight: false,
  },
];

/** True on every plan, Basic included. */
export const EVERY_PLAN = [
  "Separate logins for every employee, manager and HR admin",
  "Privacy by role, checked on our servers on every request",
  "Leave balances, half days, work from home and holidays",
  "Your company's own time zone and work week",
  "Email alerts when leave is requested or cancelled",
  "A Get started checklist to set up your company",
];
