import type { Prisma } from "@prisma/client";
import { eachDay, toDate, toKey } from "../../src/leave/leave-dates";
import { statutoryInputs, statutorySelect } from "../../src/payroll/payroll-run.inputs";
import { settingsFrom } from "../../src/payroll/payroll-settings.logic";
import { monthSalary } from "../../src/payroll/payroll.logic";
import { codeWages, pfWage, professionalTax, providentFund, salaryStructure } from "../../src/payroll/statutory/contributions.logic";
import { fyMonthIndex, fyRange } from "../../src/payroll/statutory/fy.logic";
import { yearlyTax } from "../../src/payroll/statutory/income-tax.logic";
import { salaryOn } from "../../src/employees/salary-history.logic";
import { addDays, at, dayKey, demoId, rng, type Ctx, type Org } from "./context";
import { minDay } from "./growth-text";

const FY = 2026;
/** The demo companies moved their payroll onto Monja in October 2026; April to September was paid elsewhere. */
const BEFORE_MONJA = { first: fyRange(FY).first, last: "2026-09-30" };
const MONTHS = [4, 5, 6, 7, 8, 9];

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Rough tax a previous employer would have deducted under the new regime (nil up to 12.75 lakh with the rebate). */
const previousRate = (annual: number) => (annual <= 1_275_000 ? 0 : annual <= 1_600_000 ? 0.04 : annual <= 2_000_000 ? 0.07 : annual <= 2_400_000 ? 0.1 : 0.14);

type Part = { gross: number; tds: number; pf: number; professionalTax: number };
const add = (a: Part, b: Part): Part => ({ gross: a.gross + b.gross, tds: a.tds + b.tds, pf: a.pf + b.pf, professionalTax: a.professionalTax + b.professionalTax });

/** Most people who joined after April came from another job: what that employer paid them this year (Form 12B). */
function previousEmployer(e: { id: string; salary: number; start: string }): Part | null {
  if (e.start <= BEFORE_MONJA.first) return null;
  const months = fyMonthIndex(Number(e.start.slice(5, 7)));
  const r = rng(`prior:${e.id}`);
  if (!months || r.chance(0.2)) return null;
  const monthly = Math.round(((e.salary / 12) * (0.8 + r.next() * 0.15)) / 100) * 100;
  const gross = monthly * months;
  return {
    gross, tds: Math.round((gross * previousRate(monthly * 12)) / 10) * 10,
    pf: Math.round(Math.min(monthly / 1.5, 15_000) * 0.12) * months, professionalTax: r.chance(0.3) ? 200 * months : 0,
  };
}

/**
 * Prior income for FY 2026-27: this company's April–September pay before it moved onto Monja (gross, PF and
 * professional tax month by month with the engine, TDS as the engine's yearly tax for the year's projection spread
 * evenly over the months worked), plus a previous employer's pay for people who joined after April. Demo rows are
 * recomputed in place; a row HR entered (not a demo_ id) is left alone.
 */
export async function fillPriorIncome(ctx: Ctx, org: Org) {
  const { db } = ctx;
  const [people, settingsRow, stored] = await Promise.all([
    db.employee.findMany({
      where: { orgId: org.id, startDate: { lte: toDate(ctx.today) }, OR: [{ endDate: null }, { endDate: { gte: toDate(BEFORE_MONJA.first) } }] },
      select: { id: true, salary: true, startDate: true, salaryRevisions: { select: { annualSalary: true, effectiveFrom: true } }, ...statutorySelect(FY), endDate: true },
    }),
    db.payrollSettings.findUnique({ where: { orgId: org.id } }),
    db.priorIncome.findMany({ where: { orgId: org.id, fy: FY }, select: { id: true, employeeId: true } }),
  ]);
  const settings = settingsFrom(settingsRow);
  const hr = org.hr[0] ?? org.admin;
  const owner = new Map(stored.map((s) => [s.employeeId, s.id]));
  let created = 0;
  let updated = 0;
  for (const e of people) {
    const start = dayKey(e.startDate);
    const salary = Number(e.salary);
    const inputs = statutoryInputs({ ...e, priorIncomes: [] });
    const revisions = e.salaryRevisions.map((r) => ({ annualSalary: Number(r.annualSalary), effectiveFrom: toKey(r.effectiveFrom) }));
    const ours: Part = { gross: 0, tds: 0, pf: 0, professionalTax: 0 };
    let worked = 0;
    for (const month of MONTHS) {
      const first = `${FY}-${String(month).padStart(2, "0")}-01`;
      const last = toKey(new Date(Date.UTC(FY, month, 0)));
      const days = [...eachDay(first, last)];
      const employed = days.filter((d) => d >= start && (!inputs.endDate || d <= inputs.endDate)).length;
      if (!employed) continue;
      const share = employed / days.length;
      const gross = round2((monthSalary(revisions, { first, last }, e, salary).annualSalary / 12) * share);
      const { basic } = salaryStructure(gross, settings);
      ours.gross += gross;
      ours.pf += providentFund(pfWage(codeWages(gross, basic), settings)).employee;
      ours.professionalTax += professionalTax(inputs.location, month);
      worked += share;
    }
    const previous = previousEmployer({ id: e.id, salary, start });
    if (!worked && !previous) continue;
    if (worked) {
      // The year's tax on a full year at the September salary, spread over the months this company paid before Monja.
      const annual = salaryOn(revisions, minDay(BEFORE_MONJA.last, inputs.endDate ?? BEFORE_MONJA.last), salary);
      const s = salaryStructure(annual / 12, settings);
      const pf = providentFund(pfWage(codeWages(annual / 12, s.basic), settings)).employee * 12;
      const pt = MONTHS.concat([10, 11, 12, 1, 2, 3]).reduce((t, m) => t + professionalTax(inputs.location, m), 0);
      const tax = yearlyTax({
        regime: inputs.regime, annualGross: annual, annualBasic: s.basic * 12, annualHra: s.hra * 12, annualEmployeePf: pf,
        annualProfessionalTax: pt, declarations: inputs.declarations,
      });
      ours.tds = Math.round((tax.totalTax * worked) / 12);
    }
    const total = previous ? add(previous, ours) : ours;
    const note = [previous ? "Previous employer (Form 12B)" : null, worked ? "April–September 2026 payroll before moving to Monja" : null].filter((x) => x !== null).join(" + ");
    const id = demoId("prior", e.id, FY);
    const existing = owner.get(e.id);
    if (existing && existing !== id) continue;
    const amounts = { gross: round2(total.gross), tds: total.tds, pf: total.pf, professionalTax: total.professionalTax, note };
    const enteredOn = minDay(start > BEFORE_MONJA.first ? addDays(start, 7) : "2026-10-05", ctx.today);
    await db.priorIncome.upsert({
      where: { id },
      create: { id, orgId: org.id, employeeId: e.id, fy: FY, ...amounts, enteredById: hr.userId, createdAt: at(enteredOn, "15:20") } satisfies Prisma.PriorIncomeUncheckedCreateInput,
      update: amounts,
    });
    if (existing) updated++;
    else created++;
  }
  return { created, updated };
}
