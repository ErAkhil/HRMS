import type { TaxSection } from '@prisma/client';
import { CESS_RATE, NEW_REGIME, OLD_REGIME, SURCHARGE, type Slab } from './rules-fy2026';
import { rupees } from './contributions.logic';

/** An approved declaration: the approved yearly amount. For RENT_HRA the amount is the year's rent. */
export type Declared = { section: TaxSection; amount: number; metroCity?: boolean | null };

export type TaxInput = {
  regime: 'NEW' | 'OLD';
  annualGross: number;
  annualBasic: number;
  annualHra: number;
  annualEmployeePf: number;
  annualProfessionalTax: number;
  declarations: Declared[];
};

export type TaxBreakdown = {
  regime: 'NEW' | 'OLD';
  grossSalary: number;
  hraExemption: number;
  standardDeduction: number;
  professionalTax: number;
  deductions: { section: string; claimed: number; allowed: number }[];
  taxableIncome: number;
  taxOnIncome: number;
  /** s.87A rebate, plus marginal relief just above the new regime's 12 lakh limit. */
  rebate: number;
  surcharge: number;
  cess: number;
  totalTax: number;
};

export function slabTax(income: number, slabs: readonly Slab[]): number {
  let tax = 0;
  slabs.forEach((slab, i) => {
    const top = slabs[i + 1]?.from ?? Infinity;
    if (income > slab.from) tax += (Math.min(income, top) - slab.from) * slab.rate;
  });
  return tax;
}

/**
 * Surcharge with marginal relief: crossing a threshold may not raise tax plus surcharge by more than the income
 * above that threshold.
 */
export function surcharge(income: number, tax: number, slabs: readonly Slab[], maxRate: number): number {
  const rateAt = (n: number) => Math.min(maxRate, [...SURCHARGE].reverse().find((s) => n > s.from)?.rate ?? 0);
  const rate = rateAt(income);
  if (rate === 0) return 0;
  const threshold = [...SURCHARGE].reverse().find((s) => income > s.from)?.from ?? 0;
  const atThreshold = slabTax(threshold, slabs) * (1 + rateAt(threshold));
  const capped = Math.min(tax * (1 + rate), atThreshold + (income - threshold));
  return Math.max(0, capped - tax);
}

const sum = (list: readonly Declared[], section: TaxSection) => list.filter((d) => d.section === section).reduce((t, d) => t + d.amount, 0);

function hraExemption(input: TaxInput): number {
  const rent = input.declarations.filter((d) => d.section === 'RENT_HRA');
  const yearlyRent = sum(rent, 'RENT_HRA');
  if (!yearlyRent || !input.annualHra) return 0;
  const metro = rent.some((d) => d.metroCity === true);
  const cityLimit = input.annualBasic * (metro ? OLD_REGIME.hraMetroShare : OLD_REGIME.hraOtherShare);
  const rentOver = yearlyRent - input.annualBasic * OLD_REGIME.hraRentOverBasic;
  return rupees(Math.max(0, Math.min(input.annualHra, rentOver, cityLimit)));
}

const OLD_SECTIONS = ['SEC_80C', 'SEC_80D', 'HOME_LOAN_24B', 'NPS_80CCD1B', 'EDUCATION_LOAN_80E', 'DONATION_80G', 'OTHER'] as const;

function chapterDeductions(input: TaxInput) {
  return OLD_SECTIONS.map((section) => {
    const declared = sum(input.declarations, section);
    const claimed = rupees(section === 'SEC_80C' ? declared + input.annualEmployeePf : declared);
    const cap = OLD_REGIME.caps[section];
    return { section, claimed, allowed: cap === null ? claimed : Math.min(claimed, cap) };
  }).filter((d) => d.claimed > 0);
}

/** Yearly income tax on salary for one regime, from projected yearly figures. */
export function yearlyTax(input: TaxInput): TaxBreakdown {
  const isNew = input.regime === 'NEW';
  const rules = isNew ? NEW_REGIME : OLD_REGIME;
  const grossSalary = rupees(input.annualGross);
  const hra = isNew ? 0 : hraExemption(input);
  const standardDeduction = Math.min(rules.standardDeduction, Math.max(0, grossSalary - hra));
  const professionalTax = isNew ? 0 : rupees(Math.min(input.annualProfessionalTax, OLD_REGIME.professionalTaxMax));
  const deductions = isNew ? [] : chapterDeductions(input);
  const salaryIncome = Math.max(0, grossSalary - hra - standardDeduction - professionalTax);
  const taxableIncome = Math.max(0, salaryIncome - deductions.reduce((t, d) => t + d.allowed, 0));

  const taxOnIncome = rupees(slabTax(taxableIncome, rules.slabs));
  let rebate = 0;
  if (taxableIncome <= rules.rebateLimit) rebate = Math.min(taxOnIncome, rules.rebateMax);
  else if (isNew) rebate = Math.max(0, taxOnIncome - (taxableIncome - NEW_REGIME.rebateLimit));
  const afterRebate = taxOnIncome - rebate;

  const maxRate = isNew ? NEW_REGIME.surchargeMaxRate : 1;
  const sur = rupees(surcharge(taxableIncome, afterRebate, rules.slabs, maxRate));
  const cess = rupees((afterRebate + sur) * CESS_RATE);
  return {
    regime: input.regime, grossSalary, hraExemption: hra, standardDeduction, professionalTax, deductions,
    taxableIncome, taxOnIncome, rebate, surcharge: sur, cess, totalTax: afterRebate + sur + cess,
  };
}

/** This month's TDS: what is still owed for the year, spread evenly over the months left, this one included. */
export function monthlyTds(yearTax: number, deductedSoFar: number, monthsLeft: number): number {
  return Math.max(0, rupees((yearTax - deductedSoFar) / Math.max(1, monthsLeft)));
}
