import type { Plan } from "@prisma/client";

export type TitleBand = readonly [title: string, minLakh: number, maxLakh: number];
export type DeptSpec = { description: string; color: string; head: TitleBand; lead: TitleBand; titles: readonly TitleBand[] };

/** Departments demo people can join, with the titles and annual pay bands (in lakh INR) that fit them. */
export const DEPARTMENTS: Record<string, DeptSpec> = {
  Engineering: {
    description: "Product and delivery", color: "#0ea5e9", head: ["Engineering Manager", 30, 40], lead: ["Tech Lead", 26, 34],
    titles: [["Software Engineer", 9, 16], ["Senior Software Engineer", 18, 26], ["QA Engineer", 7, 12], ["DevOps Engineer", 14, 22], ["Frontend Developer", 9, 15]],
  },
  Sales: {
    description: "Sales and client success", color: "#f59e0b", head: ["Sales Manager", 24, 30], lead: ["Key Account Manager", 16, 22],
    titles: [["Sales Executive", 6, 9], ["Account Executive", 8, 12], ["Inside Sales Representative", 5, 7], ["Business Development Executive", 6, 9]],
  },
  "Human Resources": {
    description: "People operations", color: "#10b981", head: ["HR Manager", 14, 20], lead: ["HR Business Partner", 12, 16],
    titles: [["HR Executive", 6, 9], ["Talent Acquisition Specialist", 7, 10]],
  },
  Finance: {
    description: "Accounts, payroll and compliance", color: "#8b5cf6", head: ["Finance Manager", 22, 30], lead: ["Finance Lead", 16, 22],
    titles: [["Accountant", 6, 9], ["Financial Analyst", 9, 14], ["Payroll Specialist", 7, 10], ["Accounts Executive", 5, 7]],
  },
  Operations: {
    description: "Facilities, admin and day-to-day running", color: "#64748b", head: ["Operations Manager", 18, 26], lead: ["Operations Lead", 12, 16],
    titles: [["Operations Executive", 5, 8], ["Admin Executive", 4.5, 6], ["Facilities Coordinator", 4.5, 6.5], ["Procurement Executive", 6, 8]],
  },
  Design: {
    description: "Product, brand and visual design", color: "#ec4899", head: ["Design Manager", 22, 30], lead: ["Design Lead", 18, 24],
    titles: [["UI/UX Designer", 9, 14], ["Graphic Designer", 6, 9], ["Product Designer", 12, 18], ["Motion Designer", 8, 12]],
  },
  "Customer Support": {
    description: "Customer help desk and technical support", color: "#14b8a6", head: ["Support Manager", 16, 22], lead: ["Support Team Lead", 10, 14],
    titles: [["Support Engineer", 5, 8], ["Customer Support Associate", 4, 6], ["Technical Support Specialist", 6, 9]],
  },
  Marketing: {
    description: "Brand, content and demand generation", color: "#f43f5e", head: ["Marketing Manager", 20, 28], lead: ["Marketing Lead", 14, 18],
    titles: [["Digital Marketing Executive", 6, 9], ["Content Writer", 5, 7.5], ["SEO Specialist", 6, 9], ["Social Media Executive", 5, 7]],
  },
  "Data & Analytics": {
    description: "Reporting, data platforms and insights", color: "#0284c7", head: ["Analytics Manager", 30, 38], lead: ["Lead Data Scientist", 26, 32],
    titles: [["Data Analyst", 9, 14], ["Data Engineer", 14, 22], ["BI Developer", 10, 15]],
  },
  Logistics: {
    description: "Fleet, warehousing and dispatch", color: "#ea580c", head: ["Logistics Manager", 16, 22], lead: ["Warehouse Supervisor", 8, 11],
    titles: [["Dispatch Coordinator", 4.5, 6.5], ["Fleet Executive", 4.5, 6], ["Warehouse Executive", 4, 5.5], ["Route Planner", 6, 8]],
  },
  "Clinical Solutions": {
    description: "Clinical workflows and hospital onboarding", color: "#16a34a", head: ["Clinical Solutions Manager", 22, 28], lead: ["Implementation Lead", 14, 18],
    titles: [["Implementation Specialist", 7, 10], ["Clinical Analyst", 8, 12], ["Product Specialist", 9, 13]],
  },
};

export const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditi", "Ishaan", "Diya", "Arjun", "Saanvi", "Reyansh", "Kiara", "Kabir", "Myra", "Vihaan", "Anika", "Ayaan",
  "Riya", "Dhruv", "Tara", "Krishna", "Avni", "Yash", "Prisha", "Atharv", "Navya", "Rudra", "Ira", "Shaurya", "Mahika", "Parth",
  "Nitya", "Arnav", "Jhanvi", "Lakshay", "Sana", "Pranav", "Ritika", "Omkar", "Bhavna", "Tushar", "Shreya", "Mohit", "Pallavi",
  "Kunal", "Neelam", "Sameer", "Payal", "Devansh", "Charvi", "Hemant", "Radhika", "Abhinav", "Gayatri", "Chirag", "Sonal", "Ankit",
  "Madhuri", "Akash", "Trisha", "Naveen", "Srishti", "Ravi", "Anjali", "Imran", "Zoya", "Joseph", "Sarah", "Harleen", "Gurpreet",
  "Venkat", "Lavanya", "Karthik", "Deepika", "Sai", "Keerthi", "Arun", "Bhargavi", "Mukesh", "Uma", "Rakesh", "Sunita", "Tanmay",
];

export const LAST_NAMES = [
  "Sharma", "Patel", "Reddy", "Nair", "Iyer", "Menon", "Kulkarni", "Deshpande", "Chatterjee", "Banerjee", "Mukherjee", "Das",
  "Ghosh", "Sen", "Bhattacharya", "Rathore", "Chauhan", "Yadav", "Tripathi", "Shukla", "Awasthi", "Srivastava", "Saxena", "Goyal",
  "Mittal", "Agrawal", "Jain", "Kothari", "Shetty", "Pai", "Kamath", "Naidu", "Rao", "Pillai", "Varghese", "Thomas", "Fernandes",
  "D'Souza", "Qureshi", "Ansari", "Sethi", "Ahuja", "Khanna", "Malhotra", "Bedi", "Dhillon", "Sidhu", "Joshi", "Bhatt", "Pandya",
  "Trivedi", "Parikh", "Gokhale", "Apte", "Hegde", "Subramanian", "Krishnamurthy", "Ganguly", "Mohanty", "Patnaik", "Rawat", "Negi",
];

export const EXIT_REASONS = ["Resignation", "Resignation", "Relocation", "Contract End", "Termination"] as const;

/** A named person the spec fixes; everyone else gets a generated name. */
export type NamedPerson = { firstName: string; lastName: string; title: string; salaryLakh: number; startDate: string };

export type GrowSpec = {
  slug: string;
  /** New departments: the first two are headed by new managers, the third by a senior employee. */
  newDepartments: [string, string, string];
  extraHr: boolean;
  leavers: number;
  upcomingExit: boolean;
};

export const GROW: GrowSpec[] = [
  { slug: "monja", newDepartments: ["Finance", "Customer Support", "Marketing"], extraHr: true, leavers: 2, upcomingExit: true },
  { slug: "infosys", newDepartments: ["Finance", "Operations", "Data & Analytics"], extraHr: false, leavers: 1, upcomingExit: true },
  { slug: "unikove", newDepartments: ["Design", "Customer Support", "Marketing"], extraHr: false, leavers: 2, upcomingExit: true },
  { slug: "netsmartz", newDepartments: ["Operations", "Marketing", "Finance"], extraHr: false, leavers: 1, upcomingExit: true },
  { slug: "ibm", newDepartments: ["Finance", "Data & Analytics", "Operations"], extraHr: true, leavers: 2, upcomingExit: true },
];

export type NewCompany = {
  slug: string; name: string; domain: string; plan: Plan; trialDays?: number;
  address: string; taxId: string;
  admin: NamedPerson;
  /** Department name and how many people under its manager; the first department is headed by the admin's General. */
  teams: { dept: string; staff: number; hasManager: boolean }[];
  hr: boolean;
  leavers: number;
};

export const NEW_COMPANIES: NewCompany[] = [
  {
    slug: "saffron-leaf", name: "Saffron Leaf Studio", domain: "saffronleaf.in", plan: "BASIC",
    address: "C-14, Sardar Patel Marg, C-Scheme, Jaipur, Rajasthan 302001", taxId: "08AAKFS4821M1Z3",
    admin: { firstName: "Devika", lastName: "Rathore", title: "Founder & Creative Director", salaryLakh: 24, startDate: "2021-06-01" },
    teams: [{ dept: "Design", staff: 4, hasManager: true }, { dept: "Marketing", staff: 2, hasManager: false }],
    hr: false, leavers: 1,
  },
  {
    slug: "vayu-logistics", name: "Vayu Logistics Pvt Ltd", domain: "vayulogistics.in", plan: "PRO",
    address: "Plot 112, Udyog Vihar Phase IV, Gurugram, Haryana 122015", taxId: "06AADCV7315K1Z8",
    admin: { firstName: "Kunal", lastName: "Malik", title: "Managing Director", salaryLakh: 42, startDate: "2021-02-15" },
    teams: [
      { dept: "Logistics", staff: 6, hasManager: true }, { dept: "Sales", staff: 4, hasManager: true },
      { dept: "Finance", staff: 2, hasManager: true }, { dept: "Operations", staff: 2, hasManager: false },
    ],
    hr: true, leavers: 1,
  },
  {
    slug: "kalpa-health", name: "Kalpa Health Systems", domain: "kalpahealth.in", plan: "PRO_PLUS", trialDays: 14,
    address: "4th Floor, Sai Capital, Baner Road, Pune, Maharashtra 411045", taxId: "27AAHCK9054P1Z2",
    admin: { firstName: "Aparna", lastName: "Gokhale", title: "Chief Executive Officer", salaryLakh: 45, startDate: "2022-01-10" },
    teams: [
      { dept: "Engineering", staff: 5, hasManager: true }, { dept: "Clinical Solutions", staff: 3, hasManager: true },
      { dept: "Customer Support", staff: 2, hasManager: false },
    ],
    hr: true, leavers: 1,
  },
];

export const LEAVE_ENTITLEMENTS = [
  { leaveType: "ANNUAL" as const, total: 24 },
  { leaveType: "SICK" as const, total: 12 },
  { leaveType: "CASUAL" as const, total: 6 },
];
export const BALANCE_YEARS = [2026, 2027] as const;
