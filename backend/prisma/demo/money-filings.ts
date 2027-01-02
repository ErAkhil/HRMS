import type { PrismaClient } from "@prisma/client";
import { addDays, demoId, rng, toDate, type Ctx, type Org } from "./context";
import { PAID_MONTHS } from "./money-payroll";

/**
 * Made-up company PANs (fourth letter C = company) and GST state codes, matching each company's TAN city. A GSTIN is the
 * state code, the PAN, the entity number, Z and a check character; companies marked `b2c` buy without one.
 */
const COMPANY: Record<string, { pan: string; state: string; b2c?: boolean }> = {
  monja: { pan: "AAJCM4417K", state: "07" },
  infosys: { pan: "AABCI1209F", state: "29" },
  unikove: { pan: "AAECU6623L", state: "07" },
  netsmartz: { pan: "AAGCN3381D", state: "03", b2c: true },
  ibm: { pan: "AAACI4403L", state: "29" },
  "vayu-logistics": { pan: "AAKCV7315K", state: "06" },
  "kalpa-health": { pan: "AALCK9054P", state: "27", b2c: true },
};

/** TDS on salaries is due by the 7th of the next month. */
const DEPOSIT_DAY = 7;

/**
 * Company PAN and GST billing details, and the challan that paid each run's TDS (deposited on the 7th of the next
 * month, so only months whose due date has passed). Fields HR has filled and challans HR entered are left alone.
 */
export async function fillFilings(ctx: Ctx, org: Org) {
  const { db } = ctx;
  const c = COMPANY[org.slug];
  if (c) {
    await db.organization.updateMany({ where: { id: org.id, pan: null }, data: { pan: c.pan } });
    const gstin = c.b2c ? null : `${c.state}${c.pan}1Z${rng(`gstin:${org.slug}`).pick([..."0123456789ABCDEFGHJKLMNPQRSTUVWXYZ"])}`;
    await db.organization.updateMany({
      where: { id: org.id, billingStateCode: null, gstin: null },
      data: { gstin, billingStateCode: c.state, billingName: `${org.name} Private Limited` },
    });
  }
  return { challans: await addChallans(db, ctx.today, org) };
}

async function addChallans(db: PrismaClient, today: string, org: Org) {
  const hr = org.hr.find((h) => h.isActive) ?? org.admin;
  let n = 0;
  for (const { year, month } of PAID_MONTHS) {
    const run = await db.payrollRun.findUnique({ where: { orgId_month_year: { orgId: org.id, month, year } }, select: { id: true } });
    if (!run) continue;
    const { _sum } = await db.payslip.aggregate({ where: { payrollRunId: run.id }, _sum: { taxDeduction: true } });
    const tax = Number(_sum.taxDeduction ?? 0);
    const next = new Date(Date.UTC(year, month, 1));
    const nextFirst = next.toISOString().slice(0, 10);
    const deposit = addDays(nextFirst, DEPOSIT_DAY - 1);
    if (tax <= 0 || deposit > today) continue;
    const r = rng(`challan:${org.slug}:${year}-${month}`);
    const res = await db.tdsChallan.createMany({
      data: [{
        id: demoId("tds-challan", org.slug, year, month), orgId: org.id, month, year,
        bsrCode: String(r.int(1_000_000, 9_999_999)), depositDate: toDate(deposit), challanSerial: String(r.int(10_000, 99_999)),
        tax, enteredById: hr.userId,
      }],
      skipDuplicates: true,
    });
    n += res.count;
  }
  return n;
}
