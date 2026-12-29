import { monthlyPay } from '../payroll.logic';
import {
  DEFAULT_SETTINGS, codeWages, esi, esiCovered, esiPeriodStart, pfWage, professionalTax, providentFund, salaryStructure,
} from './contributions.logic';

describe('salaryStructure', () => {
  it('keeps the original structure by default, to the paisa', () => {
    for (const annual of [120_000, 600_000, 987_654, 1_800_000, 3_333_333]) {
      const old = monthlyPay(annual);
      expect(salaryStructure(old.grossPay, DEFAULT_SETTINGS)).toEqual({ basic: old.basicSalary, hra: old.hra, allowances: old.allowances });
    }
  });

  it('uses the company basic and HRA percent, HRA never above the rest of pay', () => {
    // 50% of 1,00,000 = 50,000 basic; HRA 40% of that = 20,000; allowances the remaining 30,000.
    expect(salaryStructure(100_000, { ...DEFAULT_SETTINGS, basicPercent: 50 })).toEqual({ basic: 50_000, hra: 20_000, allowances: 30_000 });
    // 90% basic leaves 10,000, less than 40% of basic, so HRA takes all of it.
    expect(salaryStructure(100_000, { ...DEFAULT_SETTINGS, basicPercent: 90 })).toEqual({ basic: 90_000, hra: 10_000, allowances: 0 });
  });
});

describe('codeWages (50% rule)', () => {
  it('adds back the excluded pay above half of gross', () => {
    // Gross 1,00,000, basic 40,000: excluded 60,000 is 10,000 over half, so wages are 50,000.
    expect(codeWages(100_000, 40_000)).toBe(50_000);
  });
  it('is the basic when basic is at least half', () => {
    expect(codeWages(100_000, 66_666.67)).toBe(66_666.67);
  });
});

describe('PF', () => {
  it('caps the PF wage at the ceiling unless the company pays on the full basic', () => {
    expect(pfWage(40_000, DEFAULT_SETTINGS)).toBe(15_000);
    expect(pfWage(12_000, DEFAULT_SETTINGS)).toBe(12_000);
    expect(pfWage(40_000, { ...DEFAULT_SETTINGS, pfFullBasic: true })).toBe(40_000);
    expect(pfWage(40_000, { ...DEFAULT_SETTINGS, pfWageCeiling: 25_000 })).toBe(25_000);
  });

  it('splits the employer share into EPS (8.33% up to 15,000) and EPF', () => {
    // 12% of 15,000 = 1,800; EPS 8.33% = 1,249.50 -> 1,250; EPF 1,800 - 1,250 = 550.
    expect(providentFund(15_000)).toEqual({ employee: 1800, employerEpf: 550, employerEps: 1250 });
    // Full basic 25,000: 12% = 3,000 each; EPS still on 15,000 = 1,250; EPF 1,750.
    expect(providentFund(25_000)).toEqual({ employee: 3000, employerEpf: 1750, employerEps: 1250 });
    // 10,000: 1,200; EPS 833; EPF 367.
    expect(providentFund(10_000)).toEqual({ employee: 1200, employerEpf: 367, employerEps: 833 });
    expect(providentFund(0)).toEqual({ employee: 0, employerEpf: 0, employerEps: 0 });
  });
});

describe('ESI', () => {
  it('charges 0.75% and 3.25% of gross when covered', () => {
    expect(esi(20_000, true)).toEqual({ employee: 150, employer: 650 });
    // 116.25 -> 116 and 503.75 -> 504.
    expect(esi(15_500, true)).toEqual({ employee: 116, employer: 504 });
    expect(esi(20_000, false)).toEqual({ employee: 0, employer: 0 });
  });

  it('fixes coverage for the contribution period by its first paid month', () => {
    expect(esiCovered(20_000, DEFAULT_SETTINGS, [])).toBe(true);
    expect(esiCovered(21_000, DEFAULT_SETTINGS, [])).toBe(true);
    expect(esiCovered(22_000, DEFAULT_SETTINGS, [])).toBe(false);
    // A raise to 25,000 in the period keeps ESI; dropping to 15,000 does not start it.
    expect(esiCovered(25_000, DEFAULT_SETTINGS, [{ esiDeduction: 150 }])).toBe(true);
    expect(esiCovered(15_000, DEFAULT_SETTINGS, [{ esiDeduction: 0 }, { esiDeduction: 0 }])).toBe(false);
    expect(esiCovered(15_000, { ...DEFAULT_SETTINGS, esiEnabled: false }, [])).toBe(false);
  });

  it('knows the April and October periods', () => {
    expect([4, 9, 10, 12, 1, 3].map(esiPeriodStart)).toEqual([4, 4, 10, 10, 10, 10]);
  });
});

describe('professionalTax', () => {
  it('uses the office amount, the February amount in February, and none without an office', () => {
    expect(professionalTax(null, 2)).toBe(0);
    expect(professionalTax({ ptMonthly: 200, ptFebruary: 300 }, 2)).toBe(300);
    expect(professionalTax({ ptMonthly: 200, ptFebruary: 300 }, 3)).toBe(200);
    expect(professionalTax({ ptMonthly: 200, ptFebruary: null }, 2)).toBe(200);
    expect(professionalTax({ ptMonthly: 0, ptFebruary: null }, 5)).toBe(0);
  });
});
