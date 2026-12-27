import { PrismaClient, type UserRole } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

// Empties EVERY table, then loads five companies of ten people each. Irreversible: take a backup first.
// Usage: CONFIRM_WIPE=<database name> DATABASE_URL=... npx tsx prisma/seed-companies.ts

type Person = [firstName: string, lastName: string, title: string, salary: number];
type Company = {
  name: string; slug: string; domain: string;
  admin: Person; adminEmail?: string; adminRole: UserRole;
  hr: Person; managers: [Person, Person]; employees: Person[];
};

const COMPANIES: Company[] = [
  {
    name: "Monja Technologies", slug: "monja", domain: "monja.com", adminRole: "SUPER_ADMIN",
    admin: ["Akhil", "Mittal", "Founder & CEO", 4800000], adminEmail: "akhil@monja.com",
    hr: ["Ritu", "Malhotra", "HR Manager", 1400000],
    managers: [["Vikram", "Rao", "Engineering Manager", 3200000], ["Sneha", "Iyer", "Sales Manager", 2600000]],
    employees: [
      ["Rohan", "Verma", "Software Engineer", 1500000], ["Ananya", "Gupta", "Software Engineer", 1450000], ["Karan", "Shah", "QA Engineer", 1100000],
      ["Pooja", "Nair", "Account Executive", 950000], ["Aditya", "Kulkarni", "Sales Executive", 900000], ["Meera", "Joshi", "Customer Success Associate", 850000],
    ],
  },
  {
    name: "Infosys", slug: "infosys", domain: "infosys.com", adminRole: "HR_ADMIN",
    admin: ["Jyotika", "", "Company Administrator", 3000000], adminEmail: "jyotika@infosys.com",
    hr: ["Suresh", "Menon", "HR Business Partner", 1600000],
    managers: [["Deepa", "Krishnan", "Delivery Manager", 3400000], ["Arvind", "Pillai", "Project Manager", 2900000]],
    employees: [
      ["Nikhil", "Reddy", "Systems Engineer", 900000], ["Shruti", "Bhat", "Systems Engineer", 880000], ["Manish", "Agarwal", "Senior Systems Engineer", 1200000],
      ["Divya", "Srinivasan", "Technology Analyst", 1350000], ["Rahul", "Desai", "Test Engineer", 850000], ["Kavya", "Hegde", "Business Analyst", 1250000],
    ],
  },
  {
    name: "Unikove Technologies", slug: "unikove", domain: "unikove.com", adminRole: "HR_ADMIN",
    admin: ["Neha", "Kapoor", "Company Administrator", 2800000],
    hr: ["Amit", "Saxena", "HR Executive", 1000000],
    managers: [["Rajesh", "Chauhan", "Engineering Manager", 3000000], ["Swati", "Mishra", "Product Manager", 2700000]],
    employees: [
      ["Varun", "Bansal", "Full Stack Developer", 1300000], ["Ishita", "Sinha", "Frontend Developer", 1150000], ["Gaurav", "Tiwari", "DevOps Engineer", 1400000],
      ["Priyanka", "Dubey", "UI/UX Designer", 1050000], ["Harsh", "Pandey", "Product Analyst", 1000000], ["Tanvi", "Arora", "Content Strategist", 800000],
    ],
  },
  {
    name: "Netsmartz LLP", slug: "netsmartz", domain: "netsmartz.com", adminRole: "HR_ADMIN",
    admin: ["Manpreet", "Kaur", "Company Administrator", 2700000],
    hr: ["Simran", "Gill", "HR Manager", 1300000],
    managers: [["Harpreet", "Singh", "Delivery Head", 3100000], ["Ankur", "Sood", "Business Development Manager", 2500000]],
    employees: [
      ["Jaspreet", "Sandhu", "PHP Developer", 900000], ["Rohit", "Thakur", "Mobile Developer", 1100000], ["Navneet", "Bhalla", "QA Analyst", 800000],
      ["Kirti", "Sharma", "Business Development Executive", 750000], ["Sahil", "Grewal", "Lead Generation Executive", 650000], ["Megha", "Chopra", "Presales Consultant", 1000000],
    ],
  },
  {
    name: "IBM", slug: "ibm", domain: "ibm.com", adminRole: "HR_ADMIN",
    admin: ["Sanjay", "Bhatt", "Company Administrator", 3600000],
    hr: ["Lakshmi", "Narayanan", "HR Partner", 1800000],
    managers: [["Prakash", "Raman", "Technical Manager", 3800000], ["Farah", "Khan", "Consulting Manager", 3500000]],
    employees: [
      ["Abhishek", "Jain", "Software Developer", 1600000], ["Nandini", "Rao", "Data Scientist", 2000000], ["Siddharth", "Mehta", "Cloud Engineer", 1800000],
      ["Ayesha", "Siddiqui", "Associate Consultant", 1400000], ["Vivek", "Chandra", "Consultant", 1700000], ["Ritika", "Bose", "Business Analyst", 1500000],
    ],
  },
];

const DEPARTMENTS = [
  { name: "Management", description: "Leadership and administration", color: "#6366f1" },
  { name: "Human Resources", description: "People operations", color: "#10b981" },
  { name: "Engineering", description: "Product and delivery", color: "#0ea5e9" },
  { name: "Sales", description: "Sales and client success", color: "#f59e0b" },
];

const LEAVE = [{ type: "ANNUAL" as const, total: 24 }, { type: "SICK" as const, total: 12 }, { type: "CASUAL" as const, total: 6 }];

const emailOf = (c: Company, [first, last]: Person) => `${[first, last].filter(Boolean).join(".")}@${c.domain}`.toLowerCase();

async function wipe(db: PrismaClient) {
  const tables = await db.$queryRaw<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename.replace(/"/g, '""')}"`).join(", ");
  await db.$executeRawUnsafe(`truncate table ${list} restart identity cascade`);
}

async function seedCompany(db: PrismaClient, c: Company, hash: string, year: number) {
  const org = await db.organization.create({ data: { name: c.name, slug: c.slug, plan: "PRO_MAX" } });
  const dept: Record<string, string> = {};
  for (const d of DEPARTMENTS) dept[d.name] = (await db.department.create({ data: { ...d, orgId: org.id } })).id;

  let n = 0;
  const add = async (p: Person, role: UserRole, department: string, managerId: string | null, email = emailOf(c, p)) => {
    n += 1;
    const user = await db.user.create({ data: { email, passwordHash: hash, role, orgId: org.id } });
    const employee = await db.employee.create({
      data: {
        userId: user.id, orgId: org.id, employeeCode: `EMP-${String(n).padStart(4, "0")}`,
        firstName: p[0], lastName: p[1], email, title: p[2], salary: p[3], employmentType: "Full-time",
        departmentId: dept[department], managerId, startDate: new Date(Date.UTC(2024, (n * 2) % 12, 1 + n)),
        salaryRevisions: { create: { orgId: org.id, annualSalary: p[3], effectiveFrom: new Date(Date.UTC(2024, (n * 2) % 12, 1 + n)) } },
      },
    });
    await db.leaveBalance.createMany({ data: LEAVE.map((l) => ({ employeeId: employee.id, leaveType: l.type, year, total: l.total, used: 0 })) });
    return employee.id;
  };

  const adminId = await add(c.admin, c.adminRole, "Management", null, c.adminEmail);
  const hrId = await add(c.hr, "HR_ADMIN", "Human Resources", adminId);
  const [engHead, salesHead] = [
    await add(c.managers[0], "MANAGER", "Engineering", adminId),
    await add(c.managers[1], "MANAGER", "Sales", adminId),
  ];
  for (const [i, p] of c.employees.entries()) await add(p, "EMPLOYEE", i < 3 ? "Engineering" : "Sales", i < 3 ? engHead : salesHead);

  const heads: [string, string][] = [["Management", adminId], ["Human Resources", hrId], ["Engineering", engHead], ["Sales", salesHead]];
  for (const [name, headId] of heads) await db.department.update({ where: { id: dept[name] }, data: { headId } });
  return n;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL");
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  if (process.env.CONFIRM_WIPE !== dbName) {
    throw new Error(`This empties every table in "${dbName}" on ${target.hostname}. Set CONFIRM_WIPE=${dbName} to go ahead.`);
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const hash = await bcrypt.hash("password123", 12);
    const year = new Date().getFullYear();
    await wipe(db);
    for (const c of COMPANIES) console.log(`${c.name}: ${await seedCompany(db, c, hash, year)} people`);
    console.log(`Done on ${target.hostname}/${dbName}. Every password is password123.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
