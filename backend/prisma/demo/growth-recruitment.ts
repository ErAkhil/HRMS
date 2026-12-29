import type { CandidateStage, Prisma, PrismaClient } from "@prisma/client";
import { normalizeEmail, TALENT_AREAS } from "../../src/careers/careers.logic";
import { demoId, rng, type Org } from "./context";
import { dayBetween, FIRST_NAMES, LAST_NAMES, LOCATIONS, MAIL_HOSTS, later, minDay, officeTime, phone, type Rng } from "./growth-text";

type JobSeed = { key: string; title: string; dept: string; type: "Full-time" | "Part-time" | "Contract" | "Intern"; requirements: string };

const JOBS: JobSeed[] = [
  { key: "sse", title: "Senior Software Engineer", dept: "Engineering", type: "Full-time", requirements: "5+ years with Node.js or Java, REST APIs, SQL, code reviews and mentoring." },
  { key: "fe", title: "Frontend Developer (React)", dept: "Engineering", type: "Full-time", requirements: "3+ years with React and TypeScript, accessibility and responsive layouts." },
  { key: "qa", title: "QA Automation Engineer", dept: "Engineering", type: "Contract", requirements: "Playwright or Selenium, CI pipelines, writing clear bug reports." },
  { key: "bde", title: "Business Development Executive", dept: "Sales", type: "Full-time", requirements: "2+ years in B2B sales, strong communication in English and Hindi, CRM discipline." },
  { key: "hrx", title: "HR Executive - Talent Acquisition", dept: "Human Resources", type: "Full-time", requirements: "Sourcing on LinkedIn and Naukri, scheduling interviews, offer roll-outs." },
  { key: "intern", title: "Software Engineering Intern", dept: "Engineering", type: "Intern", requirements: "Final-year B.Tech or MCA, basics of data structures and one programming language." },
  { key: "pm", title: "Product Manager", dept: "Management", type: "Full-time", requirements: "4+ years in product roles, writing specs, working with design and engineering." },
];

const SOURCES = ["LinkedIn", "Indeed", "Referral", "Direct", "Other"] as const;
const OPEN_STAGES: CandidateStage[] = ["APPLIED", "APPLIED", "APPLIED", "SCREENING", "SCREENING", "INTERVIEW", "INTERVIEW", "OFFER", "REJECTED", "REJECTED", "HIRED"];
const CLOSED_STAGES: CandidateStage[] = ["REJECTED", "REJECTED", "REJECTED", "INTERVIEW", "OFFER"];
const NOTES: Partial<Record<CandidateStage, readonly string[]>> = {
  SCREENING: ["Phone screen booked for this week.", "Good profile, checking notice period."],
  INTERVIEW: ["Technical round cleared, final round with the hiring manager pending.", "Panel interview scheduled."],
  OFFER: ["Offer sent, awaiting acceptance.", "Negotiating joining date; notice period 30 days."],
  HIRED: ["Accepted the offer. Joining next month.", "Offer accepted, background check cleared."],
  REJECTED: ["Not enough experience for the role.", "Candidate withdrew after accepting another offer.", "Salary expectations far above the band."],
};

const person = (r: Rng) => ({ first: r.pick(FIRST_NAMES), last: r.pick(LAST_NAMES) });
const emailOf = (p: { first: string; last: string }, n: number, host: string) => normalizeEmail(`${p.first}.${p.last}${n}@${host}`);

/**
 * Recruitment is PRO_PLUS (recruitment.controller.ts). The schema has no draft job: a job is open (isActive) or
 * closed (closedAt), so four are open and two closed. Each email appears once per job, as addCandidate enforces;
 * one person applies to two jobs, which the app allows.
 */
export async function fillRecruitment(db: PrismaClient, org: Org, today: string) {
  const r = rng(`jobs:${org.id}`);
  const deptNames = org.departments.map((d) => d.name);
  const jobs: Prisma.JobPostingCreateManyInput[] = [];
  const candidates: Prisma.CandidateCreateManyInput[] = [];
  const repeat = person(r);
  const repeatEmail = emailOf(repeat, r.int(1, 99), r.pick(MAIL_HOSTS));
  for (const [j, seed] of r.some(JOBS, 6).entries()) {
    const open = j < 4;
    const postedDay = open ? dayBetween(r, "2026-11-02", minDay(today, "2026-12-20")) ?? today : dayBetween(r, "2026-10-01", "2026-10-25") ?? "2026-10-05";
    const closedDay = open ? null : dayBetween(r, "2026-11-20", minDay(today, "2026-12-15"));
    const postedAt = officeTime(r, postedDay);
    const closedAt = closedDay ? later(officeTime(r, closedDay), postedAt) : null;
    const jobId = demoId("job", org.slug, seed.key);
    const department = deptNames.includes(seed.dept) ? seed.dept : deptNames[0] ?? seed.dept;
    jobs.push({
      id: jobId, orgId: org.id, title: seed.title, department, location: r.pick(LOCATIONS), type: seed.type,
      description: `${org.name} is hiring a ${seed.title} for the ${department} team. You will work with a friendly, fast-moving team on products used across India.`,
      requirements: seed.requirements, isActive: open, postedAt, closedAt,
    });
    const used = new Set<string>();
    const total = open ? r.int(6, 11) : r.int(5, 8);
    for (let i = 0; i < total; i++) {
      const p = j < 2 && i === 0 ? repeat : person(r);
      const email = j < 2 && i === 0 ? repeatEmail : emailOf(p, r.int(1, 99), r.pick(MAIL_HOSTS));
      if (used.has(email)) continue;
      used.add(email);
      const stage: CandidateStage = !open && i === 0 ? "HIRED" : r.pick(open ? OPEN_STAGES : CLOSED_STAGES);
      const appliedDay = dayBetween(r, postedDay, closedDay ?? today) ?? postedDay;
      const appliedAt = later(officeTime(r, appliedDay), postedAt);
      const updatedAt = stage === "APPLIED" ? appliedAt : later(officeTime(r, dayBetween(r, appliedDay, closedDay ?? today) ?? appliedDay), appliedAt);
      const notes = NOTES[stage];
      candidates.push({
        id: demoId("cand", org.slug, seed.key, i), jobId, name: `${p.first} ${p.last}`, email, phone: phone(r),
        stage, source: r.pick(SOURCES), notes: notes && r.chance(0.7) ? r.pick(notes) : null, appliedAt, updatedAt,
      });
    }
  }
  const [jm, cm] = await db.$transaction([
    db.jobPosting.createMany({ data: jobs, skipDuplicates: true }),
    db.candidate.createMany({ data: candidates, skipDuplicates: true }),
  ]);
  return { jobs: jm.count, candidates: cm.count };
}

const INTRO_ROLES: Record<(typeof TALENT_AREAS)[number], string> = {
  ENGINEERING: "Backend Engineer", DESIGN: "Product Designer", PRODUCT: "Associate Product Manager", HR: "HR Generalist",
  SALES: "Inside Sales Lead", CUSTOMER_SUCCESS: "Customer Success Manager", MARKETING: "Content Marketer", MANAGEMENT: "Operations Manager", OTHER: "Finance Analyst",
};
const STATUSES = ["NEW", "NEW", "REVIEWED", "CONTACTED", "ARCHIVED"] as const;

/** The public careers page's introductions (not tied to a company; only the super admin reads them). */
export async function fillTalent(db: PrismaClient, today: string) {
  const r = rng("talent");
  const rows: Prisma.TalentIntroductionCreateManyInput[] = [];
  for (let i = 0; i < 14; i++) {
    const p = person(r);
    const area = TALENT_AREAS[i % TALENT_AREAS.length];
    const years = r.int(1, 12);
    const status = r.pick(STATUSES);
    const createdAt = officeTime(r, dayBetween(r, "2026-10-01", today) ?? today, 8, 22);
    const slug = `${p.first}-${p.last}`.toLowerCase();
    rows.push({
      id: demoId("talent", i), name: `${p.first} ${p.last}`, email: emailOf(p, i + 10, r.pick(MAIL_HOSTS)), phone: r.chance(0.7) ? phone(r) : null,
      area, roleTitle: INTRO_ROLES[area], experienceYears: years, location: r.pick(LOCATIONS),
      linkedinUrl: r.chance(0.8) ? `https://www.linkedin.com/in/${slug}-${r.int(100, 999)}` : null,
      portfolioUrl: area === "DESIGN" || area === "ENGINEERING" ? `https://${slug}.dev` : null,
      intro: `Hi, I'm ${p.first}, a ${INTRO_ROLES[area].toLowerCase()} with ${years} year${years === 1 ? "" : "s"} of experience. I follow Monja's work and would love to be considered when a role opens up in ${area.toLowerCase().replace("_", " ")}. Happy to share references and work samples.`,
      status, note: status === "NEW" ? null : r.pick(["Strong profile, keep warm for Q1 hiring.", "Shared with the engineering manager.", "Not a fit right now."]),
      ip: null, createdAt, updatedAt: createdAt,
    });
  }
  return (await db.talentIntroduction.createMany({ data: rows, skipDuplicates: true })).count;
}
