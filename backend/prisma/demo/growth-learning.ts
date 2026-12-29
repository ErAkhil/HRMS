import type { Prisma, PrismaClient } from "@prisma/client";
import { COURSE_LEVELS } from "../../src/learning/learning.logic";
import { addDays, demoId, isSignInAccount, rng, toDate, type Org } from "./context";
import { dayBetween, later, maxDay, minDay, officeTime, startKey, type Rng } from "./growth-text";

type Level = (typeof COURSE_LEVELS)[number];
type CourseSeed = { key: string; title: string; category: string; duration: string; level: Level; description: string; retired?: boolean };

const COURSES: CourseSeed[] = [
  { key: "ts", title: "TypeScript for Production Apps", category: "Engineering", duration: "6 hours", level: "Intermediate", description: "Types, generics and patterns that keep large codebases safe to change." },
  { key: "aws", title: "AWS Cloud Practitioner Essentials", category: "Cloud", duration: "8 hours", level: "Beginner", description: "Core AWS services, pricing and the shared responsibility model." },
  { key: "k8s", title: "Kubernetes in Practice", category: "DevOps", duration: "3 weeks", level: "Advanced", description: "Deploy, scale and debug services on Kubernetes clusters." },
  { key: "sql", title: "SQL and Data Analysis", category: "Data", duration: "10 hours", level: "Beginner", description: "Query, join and summarise data to answer business questions." },
  { key: "lead", title: "First-Time Manager Programme", category: "Leadership", duration: "4 weeks", level: "Intermediate", description: "One-on-ones, feedback, delegation and running a healthy team." },
  { key: "sales", title: "Consultative Selling", category: "Sales", duration: "5 hours", level: "Intermediate", description: "Discovery questions, handling objections and closing with value." },
  { key: "posh", title: "POSH Awareness and Workplace Conduct", category: "HR", duration: "2 hours", level: "Beginner", description: "Mandatory training on the Prevention of Sexual Harassment Act and respectful conduct." },
  { key: "infosec", title: "Information Security Basics", category: "Engineering", duration: "90 minutes", level: "Beginner", description: "Phishing, passwords, device safety and reporting incidents." },
  { key: "design", title: "System Design Fundamentals", category: "Engineering", duration: "12 hours", level: "Advanced", description: "Caching, queues, scaling and trade-offs in distributed systems." },
  { key: "excel", title: "Advanced Excel Reporting", category: "Data", duration: "4 hours", level: "Beginner", description: "Pivot tables and lookups for monthly reports.", retired: true },
];

const MANDATORY = new Set(["posh", "infosec"]);

const EXTERNAL_CERTS = [
  { name: "AWS Certified Solutions Architect - Associate", issuer: "Amazon Web Services", years: 3 },
  { name: "Microsoft Certified: Azure Fundamentals", issuer: "Microsoft", years: 0 },
  { name: "Certified Kubernetes Application Developer", issuer: "The Linux Foundation", years: 3 },
  { name: "Google Analytics Certification", issuer: "Google", years: 1 },
  { name: "SHRM Certified Professional", issuer: "SHRM", years: 3 },
  { name: "Scrum Master Certified (SMC)", issuer: "SCRUMstudy", years: 2 },
] as const;

const PROGRESS = [0, 15, 25, 40, 55, 70, 85, 100, 100, 100] as const;

function externalCert(r: Rng, employeeId: string, key: string, today: string): Prisma.EmployeeCertificationCreateManyInput {
  const cert = r.pick(EXTERNAL_CERTS);
  const earned = dayBetween(r, "2025-01-15", today) ?? today;
  return {
    id: demoId("cert", employeeId, key), employeeId, name: cert.name, issuer: cert.issuer,
    credential: `${cert.issuer.slice(0, 3).toUpperCase()}${r.int(100_000, 999_999)}`, earnedAt: toDate(earned),
    expiresAt: cert.years ? toDate(`${Number(earned.slice(0, 4)) + cert.years}${earned.slice(4)}`) : null,
  };
}

/** Learning is PRO_PLUS (learning.controller.ts): a catalog with one retired course, enrolments and certificates. */
export async function fillLearning(db: PrismaClient, org: Org, today: string) {
  const courses: Prisma.CourseCreateManyInput[] = [];
  const created = new Map<string, string>();
  for (const c of COURSES) {
    const r = rng(`course:${org.id}:${c.key}`);
    const day = dayBetween(r, "2026-09-10", "2026-10-15") ?? "2026-09-20";
    created.set(c.key, day);
    courses.push({
      id: demoId("course", org.slug, c.key), orgId: org.id, title: c.title, description: c.description, category: c.category,
      duration: c.duration, level: c.level, isActive: !c.retired, createdAt: officeTime(r, day),
    });
  }

  const enrollments: Prisma.CourseEnrollmentCreateManyInput[] = [];
  const certs: Prisma.EmployeeCertificationCreateManyInput[] = [];
  for (const e of org.everyone) {
    if (!e.isActive) continue;
    const r = rng(`learning:${e.id}`);
    const picks = [...COURSES.filter((c) => MANDATORY.has(c.key) && r.chance(0.8)), ...r.some(COURSES.filter((c) => !MANDATORY.has(c.key)), r.int(1, 3))];
    for (const c of picks) {
      const from = maxDay(startKey(e), created.get(c.key) ?? "2026-10-01");
      const last = c.retired ? minDay(today, "2026-11-15") : today;
      const day = dayBetween(r, from, last);
      if (!day) continue;
      const enrolledAt = officeTime(r, day);
      const progress = c.retired ? r.pick([40, 100]) : r.pick(PROGRESS);
      const doneDay = progress >= 100 ? dayBetween(r, minDay(addDays(day, 1), today), today) : null;
      const completedAt = doneDay ? later(officeTime(r, doneDay), enrolledAt) : null;
      enrollments.push({ id: demoId("enrol", c.key, e.id), courseId: demoId("course", org.slug, c.key), employeeId: e.id, progress, enrolledAt, completedAt });
      if (doneDay && c.level !== "Beginner" && r.chance(0.6)) {
        certs.push({
          id: demoId("cert", e.id, c.key), employeeId: e.id, name: `${c.title} - Certificate of Completion`, issuer: `${org.name} Learning`,
          credential: `${org.slug.slice(0, 4).toUpperCase()}-${c.key.toUpperCase()}-${r.int(10_000, 99_999)}`, earnedAt: toDate(doneDay),
        });
      }
    }
    if (r.chance(0.3)) certs.push(externalCert(r, e.id, "external", today));
    // Sign-in accounts are what people demo with, so each gets something on both learning pages.
    if (!isSignInAccount(e.id)) continue;
    const sure = rng(`learning-ensure:${e.id}`);
    if (!enrollments.some((x) => x.employeeId === e.id)) {
      const day = dayBetween(sure, maxDay(startKey(e), created.get("posh") ?? "2026-10-01"), today) ?? today;
      const enrolledAt = officeTime(sure, day);
      enrollments.push({ id: demoId("enrol", "posh", e.id), courseId: demoId("course", org.slug, "posh"), employeeId: e.id, progress: 100, enrolledAt, completedAt: later(officeTime(sure, today), enrolledAt) });
    }
    if (!certs.some((x) => x.employeeId === e.id)) certs.push(externalCert(sure, e.id, "ensured", today));
  }
  const [c, en, ce] = await db.$transaction([
    db.course.createMany({ data: courses, skipDuplicates: true }),
    db.courseEnrollment.createMany({ data: enrollments, skipDuplicates: true }),
    db.employeeCertification.createMany({ data: certs, skipDuplicates: true }),
  ]);
  return { courses: c.count, enrollments: en.count, certifications: ce.count };
}
