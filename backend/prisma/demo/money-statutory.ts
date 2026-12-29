import type { Prisma, TaxRegime } from "@prisma/client";
import { sanitizeFileName } from "../../src/documents/documents.logic";
import { codeWages, DEFAULT_SETTINGS, salaryStructure, type StatutorySettings } from "../../src/payroll/statutory/contributions.logic";
import { fyRange } from "../../src/payroll/statutory/fy.logic";
import { addDays, at, dayKey, demoId, isSignInAccount, rng, type Ctx, type Emp, type Org } from "./context";
import { dayBetween, maxDay, minDay } from "./growth-text";
import {
  fakeEsi, fakePan, fakeUan, HOME_OFFICE, NAMED_REGIMES, PARTIAL_NOTE, REJECT_NOTES, SECTIONS, SETTINGS, STATES, TANS, type DeclStatus,
} from "./money-statutory-data";
import { fillPriorIncome } from "./money-prior";
import { pdfBytes } from "./setup-pdf";

export const TAX_FY = 2026;
const FY = fyRange(TAX_FY);

/**
 * Statutory payroll data for a paying company: TAN, office states and professional tax, everyone's PAN/UAN/ESI number
 * and office, payroll settings, FY 2026-27 regime choices, old-regime declarations with proof, and prior income
 * (April–September before the move onto Monja, and previous employers). Fields HR has filled and rows that exist are left alone.
 */
export async function fillStatutory(ctx: Ctx, org: Org) {
  const { db } = ctx;
  const tan = TANS[org.slug];
  if (tan) await db.organization.updateMany({ where: { id: org.id, tan: null }, data: { tan } });
  const offices = await setOfficeStates(ctx, org);
  const settings = await ensureSettings(ctx, org);
  const people = await setIdentities(ctx, org, settings);
  const reviewerFor = (e: Emp) => [...org.hr, org.admin].find((h) => h && h.id !== e.id && h.isActive) ?? null;
  const regimes = await addRegimes(ctx, org, reviewerFor);
  const declarations = await addDeclarations(ctx, org, regimes, reviewerFor);
  const prior = await fillPriorIncome(ctx, org);
  return { offices, people, regimes: regimes.written, declarations: declarations.declarations, proofs: declarations.proofs, prior };
}

async function setOfficeStates(ctx: Ctx, org: Org) {
  const rows = await ctx.db.officeLocation.findMany({ where: { orgId: org.id, state: null }, select: { id: true, address: true } });
  let n = 0;
  for (const o of rows) {
    const state = STATES.find((s) => o.address.includes(s.match));
    if (!state) continue;
    const res = await ctx.db.officeLocation.updateMany({ where: { id: o.id, state: null }, data: { state: state.name, ptMonthly: state.ptMonthly, ptFebruary: state.ptFebruary } });
    n += res.count;
  }
  return n;
}

async function ensureSettings(ctx: Ctx, org: Org): Promise<StatutorySettings> {
  await ctx.db.payrollSettings.createMany({ data: [{ orgId: org.id, ...SETTINGS[org.slug] }], skipDuplicates: true });
  const s = await ctx.db.payrollSettings.findUnique({ where: { orgId: org.id } });
  if (!s) return DEFAULT_SETTINGS;
  return { pfFullBasic: s.pfFullBasic, pfWageCeiling: s.pfWageCeiling, esiEnabled: s.esiEnabled, esiWageCeiling: s.esiWageCeiling, basicPercent: s.basicPercent, hraPercent: s.hraPercent };
}

/** PAN and UAN for everyone, an ESI number for those under the ESI ceiling, and the office they are paid from. */
async function setIdentities(ctx: Ctx, org: Org, settings: StatutorySettings) {
  const [rows, offices] = await Promise.all([
    ctx.db.employee.findMany({ where: { orgId: org.id }, select: { id: true, pan: true, uan: true, esiNumber: true, officeLocationId: true } }),
    ctx.db.officeLocation.findMany({ where: { orgId: org.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, isActive: true } }),
  ]);
  const fallback = offices.find((o) => o.isActive)?.id ?? null;
  const pick = HOME_OFFICE[org.slug];
  let n = 0;
  for (const row of rows) {
    const e = org.everyone.find((x) => x.id === row.id);
    if (!e) continue;
    const r = rng(`statutory:${e.id}`);
    const gross = e.salary / 12;
    const covered = settings.esiEnabled && codeWages(gross, salaryStructure(gross, settings).basic) <= settings.esiWageCeiling;
    const office = pick ? offices.find((o) => o.name === pick(e, r))?.id ?? fallback : fallback;
    const pan = fakePan(r, e.lastName || e.firstName);
    const uan = fakeUan(r);
    const esiNumber = fakeEsi(r);
    const data: Prisma.EmployeeUncheckedUpdateInput = {};
    if (!row.pan) data.pan = pan;
    if (!row.uan) data.uan = uan;
    if (!row.esiNumber && covered) data.esiNumber = esiNumber;
    if (!row.officeLocationId && office) data.officeLocationId = office;
    if (!Object.keys(data).length) continue;
    await ctx.db.employee.update({ where: { id: row.id }, data });
    n += 1;
  }
  return n;
}

/** Everyone paid this financial year: active people and those who left after it began. */
const paidThisYear = (org: Org, today: string, ends: Map<string, string>) =>
  org.everyone.filter((e) => dayKey(e.startDate) <= today && (e.isActive || (ends.get(e.id) ?? "") >= FY.first));

async function addRegimes(ctx: Ctx, org: Org, reviewerFor: (e: Emp) => Emp | null) {
  const ends = await endDates(ctx, org);
  const chosen = new Map<string, TaxRegime>();
  const data: Prisma.TaxRegimeChoiceCreateManyInput[] = [];
  for (const e of paidThisYear(org, ctx.today, ends)) {
    const r = rng(`regime:${e.id}`);
    const named = NAMED_REGIMES[e.email.toLowerCase()];
    const signIn = isSignInAccount(e.id);
    // No row means the new regime, which is what most people who never chose end up on.
    if (!named && !signIn && r.chance(0.15)) continue;
    const regime: TaxRegime = named ?? (r.chance(0.3) ? "OLD" : "NEW");
    const byHr = !signIn && r.chance(0.2) ? reviewerFor(e) : null;
    const start = maxDay(dayKey(e.startDate), FY.first);
    const day = dayBetween(r, start, minDay(addDays(start, 20), ctx.today)) ?? start;
    const changed = !byHr && r.chance(0.1);
    data.push({
      id: demoId("regime", e.id, TAX_FY), orgId: org.id, employeeId: e.id, fy: TAX_FY, regime, changes: changed ? 1 : 0,
      setById: byHr?.userId ?? null, createdAt: at(day, "11:15"), updatedAt: at(changed ? minDay(addDays(day, 9), ctx.today) : day, "11:15"),
    });
  }
  const { count } = await ctx.db.taxRegimeChoice.createMany({ data, skipDuplicates: true });
  const stored = await ctx.db.taxRegimeChoice.findMany({ where: { orgId: org.id, fy: TAX_FY }, select: { employeeId: true, regime: true } });
  for (const s of stored) chosen.set(s.employeeId, s.regime);
  return { written: count, chosen };
}

async function endDates(ctx: Ctx, org: Org) {
  const rows = await ctx.db.employee.findMany({ where: { orgId: org.id, endDate: { not: null } }, select: { id: true, endDate: true } });
  return new Map(rows.flatMap((e) => (e.endDate ? [[e.id, dayKey(e.endDate)] as const] : [])));
}

function statusFor(r: ReturnType<typeof rng>, created: string, today: string): DeclStatus {
  if (created >= addDays(today, -7)) return "SUBMITTED";
  if (created >= addDays(today, -30)) return r.chance(0.5) ? "APPROVED" : "SUBMITTED";
  return r.chance(0.12) ? "REJECTED" : "APPROVED";
}

async function addDeclarations(ctx: Ctx, org: Org, regimes: { chosen: Map<string, TaxRegime> }, reviewerFor: (e: Emp) => Emp | null) {
  const declarations: Prisma.TaxDeclarationCreateManyInput[] = [];
  const documents: Prisma.EmployeeDocumentCreateManyInput[] = [];
  for (const e of org.employees) {
    if (regimes.chosen.get(e.id) !== "OLD") continue;
    const r = rng(`declare:${e.id}`);
    const signIn = isSignInAccount(e.id);
    let picks = SECTIONS.filter((s) => r.chance(s.chance));
    if (picks.some((s) => s.section === "HOME_LOAN_24B")) picks = picks.filter((s) => s.section !== "RENT_HRA");
    if (!picks.length) picks = [SECTIONS[0]];
    // Sign-in accounts show both sides of the review: an approved 80C and something still waiting.
    if (signIn && !picks.some((s) => s.section === "SEC_80C")) picks.unshift(SECTIONS[0]);
    if (signIn && picks.length < 2) picks.push(SECTIONS.find((s) => s.section === "SEC_80D") ?? SECTIONS[2]);
    const from = maxDay(dayKey(e.startDate), "2026-05-04");
    picks.forEach((spec, i) => {
      const last = signIn && i > 0 ? ctx.today : addDays(ctx.today, -1);
      const [lo, hi] = signIn && i > 0 ? [maxDay(from, addDays(ctx.today, -5)), last] : signIn ? [maxDay(from, "2026-07-14"), maxDay(from, "2026-08-31")] : [from, last];
      const created = dayBetween(r, minDay(lo, last), minDay(hi, last)) ?? last;
      const status: DeclStatus = signIn ? (i === 0 ? (created < addDays(ctx.today, -7) ? "APPROVED" : "SUBMITTED") : "SUBMITTED") : statusFor(r, created, ctx.today);
      const rent = spec.section === "RENT_HRA" ? Math.min(45_000, Math.max(8_000, Math.round((e.salary / 12) * 0.2 / 1000) * 1000)) * 12 : 0;
      const amount = rent || r.pick(spec.amounts);
      const reviewer = status === "SUBMITTED" ? null : reviewerFor(e);
      const reviewDay = reviewer ? minDay(addDays(created, r.int(2, 9)), addDays(ctx.today, -1)) : null;
      const rejectNote = status === "REJECTED" ? r.pick(REJECT_NOTES) : null;
      const partial = status === "APPROVED" && r.chance(0.15);
      const approvedAmount = status === "APPROVED" ? (partial ? Math.round((amount * 0.8) / 1000) * 1000 : amount) : null;
      const hasProof = !rejectNote?.startsWith("Proof not attached") && (signIn || r.chance(0.65));
      const id = demoId("taxdecl", e.id, TAX_FY, spec.section);
      const documentId = hasProof ? demoId("doc", e.id, "tax", TAX_FY, spec.section) : null;
      if (documentId) {
        const bytes = new Uint8Array(pdfBytes(`${spec.proof} - ${e.name}`, [`Employee: ${e.name}`, `Section: ${spec.section}, FY 2026-27`, `Amount: Rs ${amount.toLocaleString("en-IN")}`]));
        documents.push({
          id: documentId, orgId: org.id, employeeId: e.id, category: "TAX_PROOF", name: `${spec.proof} (FY 2026-27)`, mimeType: "application/pdf", size: bytes.length, data: bytes,
          fileName: sanitizeFileName(`${spec.proof} ${e.name}`, "application/pdf"), uploadedBy: e.userId, createdAt: at(created, "12:40"),
          verifiedAt: status === "APPROVED" && reviewDay ? at(reviewDay, "16:10") : null, verifiedBy: status === "APPROVED" && reviewer ? reviewer.userId : null,
        });
      }
      declarations.push({
        id, orgId: org.id, employeeId: e.id, fy: TAX_FY, section: spec.section, amount, approvedAmount, status, description: r.pick(spec.descriptions),
        metroCity: spec.section === "RENT_HRA" ? r.chance(0.3) : null,
        landlordPan: spec.section === "RENT_HRA" && amount > 100_000 ? fakePan(r, r.pick(["Sharma", "Gupta", "Reddy", "Kulkarni", "Singh"])) : null,
        documentId, reviewedById: reviewer?.userId ?? null, reviewedAt: reviewDay ? at(reviewDay, "16:10") : null,
        reviewNote: rejectNote ?? (partial ? PARTIAL_NOTE : null), createdAt: at(created, "12:45"), updatedAt: at(reviewDay ?? created, reviewDay ? "16:10" : "12:45"),
      });
    });
  }
  const docs = await ctx.db.employeeDocument.createMany({ data: documents, skipDuplicates: true });
  const decl = await ctx.db.taxDeclaration.createMany({ data: declarations, skipDuplicates: true });
  return { declarations: decl.count, proofs: docs.count };
}
