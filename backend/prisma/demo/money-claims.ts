import type { ClaimCategory, ClaimStatus, Prisma, PrismaClient } from "@prisma/client";
import { claimDateProblem } from "../../src/reimbursements/claims.logic";
import { addDays, demoId, HISTORY_START, rng, toDate, type Org } from "./context";
import { approverFor, dayBetween, daysBetween, endDates, later, maxDay, minDay, notFuture, officeTime, startKey } from "./growth-text";

const CATEGORIES: Record<ClaimCategory, { min: number; max: number; notes: readonly string[] }> = {
  TRAVEL: {
    min: 450, max: 14_500,
    notes: [
      "Cab to client office in Mohali and back", "Train tickets to Delhi for the partner meeting", "Flight to Bengaluru for the quarterly review",
      "Airport taxi for the Pune site visit", "Fuel for client visits in Panchkula", "Hotel stay in Gurugram for the vendor workshop",
    ],
  },
  MEALS: {
    min: 220, max: 3_800,
    notes: ["Team lunch after the release", "Dinner with the client during the onsite", "Working lunch during the hiring drive", "Snacks for the late-night deployment"],
  },
  EQUIPMENT: {
    min: 1_200, max: 24_000,
    notes: ["Ergonomic keyboard and mouse", "Noise-cancelling headset for calls", "USB-C dock for the work laptop", "27-inch monitor for home office", "External SSD for project backups"],
  },
  MEDICAL: {
    min: 450, max: 11_000,
    notes: ["Annual health check-up", "Consultation and medicines after a fever", "Eye test and prescription glasses", "Dental treatment not covered by insurance"],
  },
  TRAINING: {
    min: 1_800, max: 28_000,
    notes: ["AWS certification exam fee", "Online course on system design", "Workshop on negotiation skills", "Conference pass for a developer summit", "Books for the leadership programme"],
  },
  OTHER: {
    min: 250, max: 4_800,
    notes: ["Courier of signed documents to the client", "Mobile data top-up during travel", "Printing of training material", "Stationery for the onboarding kits"],
  },
};
const CATEGORY_KEYS = Object.keys(CATEGORIES) as ClaimCategory[];

type ClaimRow = Prisma.ClaimCreateManyInput;
type AuditRow = Prisma.AuditLogCreateManyInput;

const ip = (seed: string) => {
  const r = rng(`ip:${seed}`);
  return `10.${r.int(10, 40)}.${r.int(0, 255)}.${r.int(2, 254)}`;
};

/** At least half an hour after submission, and never in the future. */
const reviewTime = (planned: Date, createdAt: Date) => later(notFuture(later(planned, new Date(createdAt.getTime() + 1_800_000))), createdAt);

/**
 * Expense claims from Oct to today. Recent ones are often still pending; older ones were approved or rejected by the
 * person's manager or HR, as the app's decide() records them (reviewedBy is the reviewer's user id). A withdrawn claim
 * is deleted by the app, so withdrawals exist only as the audit entries the app writes.
 */
export async function fillClaims(db: PrismaClient, org: Org, today: string): Promise<{ claims: number; audits: number }> {
  const left = await endDates(db, org);
  const claims: ClaimRow[] = [];
  const audits: AuditRow[] = [];
  for (const e of org.everyone) {
    const r = rng(`claims:${org.id}:${e.id}`);
    const lastDay = minDay(today, left.get(e.id) ?? today);
    const firstDay = maxDay(HISTORY_START, startKey(e));
    const count = e.isActive ? r.int(2, 5) : r.int(0, 2);
    for (let i = 0; i < count; i++) {
      const date = dayBetween(r, firstDay, lastDay);
      if (!date || claimDateProblem(date, today, startKey(e))) continue;
      const category = r.pick(CATEGORY_KEYS);
      const { min, max, notes } = CATEGORIES[category];
      const amount = r.int(min, max) + (r.chance(0.3) ? r.pick([0.5, 0.25, 0.75]) : 0);
      const id = demoId("claim", org.slug, e.id, i);
      const createdAt = officeTime(r, minDay(addDays(date, r.int(0, 3)), today));
      const age = daysBetween(date, today);
      const pendingChance = !e.isActive ? 0 : age <= 10 ? 0.7 : age <= 25 ? 0.3 : 0;
      const approver = approverFor(org, e, r);
      const status: ClaimStatus = r.chance(pendingChance) || !approver ? "PENDING" : r.chance(0.18) ? "REJECTED" : "APPROVED";
      const decided = status !== "PENDING" && approver;
      const reviewedAt = decided ? reviewTime(officeTime(r, minDay(addDays(date, r.int(2, 7)), today)), createdAt) : null;
      claims.push({
        id, employeeId: e.id, category, amount, date: toDate(date), description: r.pick(notes), status,
        reviewedBy: decided ? approver.userId : null, reviewedAt: reviewedAt,
        createdAt, updatedAt: reviewedAt ?? createdAt,
      });
      if (decided && reviewedAt) {
        const verb = status === "APPROVED" ? "approved" : "rejected";
        audits.push({
          id: demoId("audit", "claim", id), orgId: org.id, userId: approver.userId, userEmail: approver.email,
          action: `claim.${verb}`, resource: `Claim ${id}`,
          details: `${status === "APPROVED" ? "Approved" : "Rejected"} claim amount ${amount.toFixed(2)}`,
          ipAddress: ip(approver.id), severity: "Info", createdAt: reviewedAt,
        });
      }
    }
    if (e.isActive && r.chance(0.15)) {
      const day = dayBetween(r, maxDay(firstDay, addDays(today, -40)), today);
      if (day) {
        const amount = r.int(300, 6_000);
        audits.push({
          id: demoId("audit", "claim-withdrawn", org.slug, e.id), orgId: org.id, userId: e.userId, userEmail: e.email,
          action: "claim.withdrawn", resource: `Claim ${demoId("claim", org.slug, e.id, "w")}`,
          details: `Withdrew claim amount ${amount.toFixed(2)}`, ipAddress: ip(e.id), severity: "Info", createdAt: officeTime(r, day),
        });
      }
    }
  }
  const [made, logged] = await db.$transaction([
    db.claim.createMany({ data: claims, skipDuplicates: true }),
    db.auditLog.createMany({ data: audits, skipDuplicates: true }),
  ]);
  return { claims: made.count, audits: logged.count };
}
