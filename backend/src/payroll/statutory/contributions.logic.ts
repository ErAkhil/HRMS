import { BP, CODE_WAGES_MIN_SHARE, ESI, PF } from './rules-fy2026';

export type StatutorySettings = {
  pfFullBasic: boolean;
  pfWageCeiling: number;
  esiEnabled: boolean;
  esiWageCeiling: number;
  /** Basic as a percent of gross; null = the original structure, basic = gross / 1.5. */
  basicPercent: number | null;
  /** HRA as a percent of basic. */
  hraPercent: number;
};

export const DEFAULT_SETTINGS: StatutorySettings = {
  pfFullBasic: false,
  pfWageCeiling: PF.defaultWageCeiling,
  esiEnabled: true,
  esiWageCeiling: ESI.defaultWageCeiling,
  basicPercent: null,
  hraPercent: 40,
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const rupees = (n: number) => Math.round(n + Number.EPSILON);
const share = (amount: number, bp: number) => (amount * bp) / BP;

/** Original structure: basic = gross / 1.5, the rest HRA and allowances (40% and 10% of basic). */
const DEFAULT_REST_OF_BASIC = 0.5;

/**
 * Basic, HRA and allowances that add up to `gross`. With no basic percent set and HRA at 40% it reproduces the
 * structure payslips used before statutory payroll, to the paisa, so switching it on does not move anyone's basic.
 */
export function salaryStructure(gross: number, s: StatutorySettings): { basic: number; hra: number; allowances: number } {
  const hraRate = s.hraPercent / 100;
  if (s.basicPercent === null) {
    const basic = gross / (1 + DEFAULT_REST_OF_BASIC);
    const hraPercent = Math.min(s.hraPercent, DEFAULT_REST_OF_BASIC * 100);
    const hra = round2(basic * (hraPercent / 100));
    const allowances = round2(basic * ((DEFAULT_REST_OF_BASIC * 100 - hraPercent) / 100));
    return { basic: round2(gross - hra - allowances), hra, allowances };
  }
  const basic = round2((gross * s.basicPercent) / 100);
  const hra = round2(Math.min(basic * hraRate, gross - basic));
  return { basic, hra, allowances: round2(gross - basic - hra) };
}

/** Labour-code wages: basic, plus whatever the rest of pay has above half of gross. Equals max(basic, gross / 2). */
export function codeWages(gross: number, basic: number): number {
  const excluded = gross - basic;
  const excess = Math.max(0, excluded - gross * CODE_WAGES_MIN_SHARE);
  return round2(basic + excess);
}

export function pfWage(codeWages: number, s: StatutorySettings): number {
  return s.pfFullBasic ? codeWages : Math.min(codeWages, s.pfWageCeiling);
}

/** PF on a wage already capped by pfWage(). EPS is always on at most 15,000; EPF is the employer's rest. */
export function providentFund(pfWage: number): { employee: number; employerEpf: number; employerEps: number } {
  const employee = rupees(share(pfWage, PF.employeeBp));
  const employer = rupees(share(pfWage, PF.employerBp));
  const employerEps = Math.min(employer, rupees(share(Math.min(pfWage, PF.epsWageCap), PF.epsBp)));
  return { employee, employerEpf: employer - employerEps, employerEps };
}

export function esi(gross: number, covered: boolean): { employee: number; employer: number } {
  if (!covered || gross <= 0) return { employee: 0, employer: 0 };
  return { employee: rupees(share(gross, ESI.employeeBp)), employer: rupees(share(gross, ESI.employerBp)) };
}

/** First month (1-12) of the ESI contribution period a month is in: April or October. */
export function esiPeriodStart(month: number): number {
  return month >= 4 && month < 10 ? 4 : 10;
}

/**
 * Whether ESI applies this month. Coverage is fixed for the contribution period by the first month in it the
 * person was paid by statutory payroll, so a raise mid-period does not end it and a cut does not start it.
 * `earlierInPeriod` are this period's earlier statutory payslips, oldest first.
 */
export function esiCovered(monthlyCodeWages: number, s: StatutorySettings, earlierInPeriod: readonly { esiDeduction: number }[]): boolean {
  if (!s.esiEnabled) return false;
  const first = earlierInPeriod[0];
  if (first) return first.esiDeduction > 0;
  return monthlyCodeWages <= s.esiWageCeiling;
}

export type PtLocation = { ptMonthly: number; ptFebruary: number | null };

export function professionalTax(location: PtLocation | null, month: number): number {
  if (!location) return 0;
  const amount = month === 2 && location.ptFebruary !== null ? location.ptFebruary : location.ptMonthly;
  return rupees(amount);
}
