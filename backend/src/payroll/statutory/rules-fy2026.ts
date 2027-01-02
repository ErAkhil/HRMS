/**
 * Every statutory figure for FY 2026-27 (April 2026 to March 2027) lives here and nowhere else.
 * A chartered accountant must confirm each one before payroll is run on it: rates, slabs and ceilings change with
 * every Budget and with the labour codes.
 */

/** A slab starts above `from` (rupees a year) and is taxed at `rate` up to the next slab's `from`. */
export type Slab = { from: number; rate: number };

// Rates are in basis points (1/100 of a percent) so 8.33% of 15,000 is exactly 1,249.5, not 1,249.4999.
export const BP = 10_000;

export const PF = {
  /** CA to confirm: employee 12% of PF wage. */
  employeeBp: 1200,
  /** CA to confirm: employer 12%, of which EPS 8.33% and EPF the rest (3.67%). */
  employerBp: 1200,
  epsBp: 833,
  /** CA to confirm: EPS is always on wages up to 15,000 a month, whatever PF wage the company chooses. */
  epsWageCap: 15_000,
  /** CA to confirm: EDLI wages are PF wages up to 15,000 a month (ECR file). */
  edliWageCap: 15_000,
  /** CA to confirm: default PF wage ceiling. Reports of a rise to 25,000 from Sept 2026 conflict, so it is a company setting. */
  defaultWageCeiling: 15_000,
} as const;

/** CA to confirm: labour codes count as wages at least half of pay; the part of the excluded pay above 50% is added back. */
export const CODE_WAGES_MIN_SHARE = 0.5;

export const ESI = {
  /** CA to confirm: employee 0.75% and employer 3.25% of gross. */
  employeeBp: 75,
  employerBp: 325,
  /** CA to confirm: people with wages up to 21,000 a month are covered. */
  defaultWageCeiling: 21_000,
  /** Contribution periods start in April and October; coverage holds for the whole period. */
  periodStartMonths: [4, 10],
} as const;

export const NEW_REGIME = {
  /** CA to confirm: Finance Act 2025 figures, assumed unchanged for FY 2026-27. */
  standardDeduction: 75_000,
  slabs: [
    { from: 0, rate: 0 },
    { from: 400_000, rate: 0.05 },
    { from: 800_000, rate: 0.1 },
    { from: 1_200_000, rate: 0.15 },
    { from: 1_600_000, rate: 0.2 },
    { from: 2_000_000, rate: 0.25 },
    { from: 2_400_000, rate: 0.3 },
  ] as Slab[],
  /** CA to confirm: s.87A rebate up to 60,000 when taxable income is at most 12 lakh, with marginal relief just above. */
  rebateLimit: 1_200_000,
  rebateMax: 60_000,
  /** CA to confirm: surcharge in the new regime stops at 25%. */
  surchargeMaxRate: 0.25,
} as const;

export const OLD_REGIME = {
  /** CA to confirm. Slabs are for residents under 60; senior citizens' higher exemption is not modelled. */
  standardDeduction: 50_000,
  slabs: [
    { from: 0, rate: 0 },
    { from: 250_000, rate: 0.05 },
    { from: 500_000, rate: 0.2 },
    { from: 1_000_000, rate: 0.3 },
  ] as Slab[],
  rebateLimit: 500_000,
  rebateMax: 12_500,
  /** CA to confirm: s.16(iii) allows professional tax up to 2,500 a year. */
  professionalTaxMax: 2_500,
  /** HRA exemption: rent above 10% of basic, and at most 50% of basic in a metro city or 40% elsewhere. */
  hraRentOverBasic: 0.1,
  hraMetroShare: 0.5,
  hraOtherShare: 0.4,
  /** CA to confirm the caps (rupees a year). null = no cap; 80G is taken as approved by HR (qualifying amount). */
  caps: {
    SEC_80C: 150_000,
    SEC_80D: 100_000,
    HOME_LOAN_24B: 200_000,
    NPS_80CCD1B: 50_000,
    EDUCATION_LOAN_80E: null,
    DONATION_80G: null,
    OTHER: null,
  },
} as const;

/** CA to confirm: surcharge by taxable income; the first threshold above which income falls applies. */
export const SURCHARGE: Slab[] = [
  { from: 5_000_000, rate: 0.1 },
  { from: 10_000_000, rate: 0.15 },
  { from: 20_000_000, rate: 0.25 },
  { from: 50_000_000, rate: 0.37 },
];

/** CA to confirm: health and education cess on tax plus surcharge. */
export const CESS_RATE = 0.04;
