import { monthlyTds, yearlyTax, type TaxInput } from './income-tax.logic';

const base: TaxInput = { regime: 'NEW', annualGross: 0, annualBasic: 0, annualHra: 0, annualEmployeePf: 0, annualProfessionalTax: 0, declarations: [] };
const newRegime = (annualGross: number) => yearlyTax({ ...base, annualGross });

describe('yearlyTax, new regime', () => {
  it('owes nothing up to 12 lakh taxable (12.75 lakh salary) thanks to the rebate', () => {
    // 12,75,000 - 75,000 = 12,00,000; slabs 20,000 + 40,000 = 60,000, all rebated.
    expect(newRegime(1_275_000)).toMatchObject({ standardDeduction: 75_000, taxableIncome: 1_200_000, taxOnIncome: 60_000, rebate: 60_000, cess: 0, totalTax: 0 });
  });

  it('gives marginal relief just above 12 lakh: tax at most the income above it', () => {
    // Taxable 12,25,000: slabs 60,000 + 3,750 = 63,750; capped at 25,000, so relief 38,750; cess 1,000.
    expect(newRegime(1_300_000)).toMatchObject({ taxableIncome: 1_225_000, taxOnIncome: 63_750, rebate: 38_750, cess: 1000, totalTax: 26_000 });
  });

  it('taxes 20 lakh through the slabs with 4% cess', () => {
    // Taxable 19,25,000: 20,000 + 40,000 + 60,000 + 20% of 3,25,000 (65,000) = 1,85,000; cess 7,400.
    expect(newRegime(2_000_000)).toMatchObject({ taxOnIncome: 185_000, rebate: 0, surcharge: 0, cess: 7_400, totalTax: 192_400 });
  });

  it('ignores HRA, declarations and professional tax', () => {
    const r = yearlyTax({ ...base, annualGross: 2_000_000, annualBasic: 1_000_000, annualHra: 400_000, annualEmployeePf: 21_600, annualProfessionalTax: 2_400,
      declarations: [{ section: 'RENT_HRA', amount: 600_000, metroCity: true }, { section: 'SEC_80C', amount: 150_000 }] });
    expect(r).toMatchObject({ hraExemption: 0, professionalTax: 0, deductions: [], totalTax: 192_400 });
  });

  it('adds surcharge with marginal relief just above 50 lakh', () => {
    // Taxable 50,10,000: slab tax 3,00,000 up to 24L + 30% of 26,10,000 = 10,83,000. 10% surcharge would be 1,08,300,
    // but tax + surcharge may exceed tax at 50L (10,80,000) by at most 10,000: surcharge 7,000. Cess 4% of 10,90,000.
    expect(newRegime(5_085_000)).toMatchObject({ taxableIncome: 5_010_000, taxOnIncome: 1_083_000, surcharge: 7_000, cess: 43_600, totalTax: 1_133_600 });
  });

  it('caps the new regime surcharge at 25%', () => {
    // Taxable 6 crore: 3,00,000 + 30% of 5,76,00,000 = 1,75,80,000; 25% = 43,95,000; cess 4% of 2,19,75,000.
    expect(newRegime(60_075_000)).toMatchObject({ taxOnIncome: 17_580_000, surcharge: 4_395_000, cess: 879_000, totalTax: 22_854_000 });
  });
});

describe('yearlyTax, old regime', () => {
  const old: TaxInput = {
    regime: 'OLD', annualGross: 1_000_000, annualBasic: 600_000, annualHra: 240_000, annualEmployeePf: 72_000, annualProfessionalTax: 2_400,
    declarations: [{ section: 'RENT_HRA', amount: 240_000, metroCity: false }, { section: 'SEC_80C', amount: 100_000 }, { section: 'SEC_80D', amount: 30_000 }],
  };

  it('works a full example: HRA, standard deduction, professional tax, 80C with PF, 80D', () => {
    // HRA: min(2,40,000 received, 2,40,000 rent - 60,000, 40% of 6,00,000) = 1,80,000.
    // Salary income 10,00,000 - 1,80,000 - 50,000 - 2,400 = 7,67,600.
    // 80C 1,00,000 + PF 72,000 = 1,72,000, allowed 1,50,000; 80D 30,000. Taxable 5,87,600.
    // Tax 12,500 + 20% of 87,600 (17,520) = 30,020; cess 1,200.80 -> 1,201.
    expect(yearlyTax(old)).toEqual({
      regime: 'OLD', grossSalary: 1_000_000, hraExemption: 180_000, standardDeduction: 50_000, professionalTax: 2_400,
      deductions: [{ section: 'SEC_80C', claimed: 172_000, allowed: 150_000 }, { section: 'SEC_80D', claimed: 30_000, allowed: 30_000 }],
      taxableIncome: 587_600, taxOnIncome: 30_020, rebate: 0, surcharge: 0, cess: 1_201, totalTax: 31_221,
    });
  });

  it('uses 50% of basic in a metro city', () => {
    // Rent 4,00,000 - 60,000 = 3,40,000; metro limit 3,00,000; HRA received 2,40,000 is the smallest.
    const r = yearlyTax({ ...old, declarations: [{ section: 'RENT_HRA', amount: 400_000, metroCity: true }] });
    expect(r.hraExemption).toBe(240_000);
    // Non-metro: 40% of basic = 2,40,000 too; with HRA received 3,00,000 the city limit decides.
    expect(yearlyTax({ ...old, annualHra: 300_000, declarations: [{ section: 'RENT_HRA', amount: 400_000, metroCity: false }] }).hraExemption).toBe(240_000);
    expect(yearlyTax({ ...old, annualHra: 300_000, declarations: [{ section: 'RENT_HRA', amount: 400_000, metroCity: true }] }).hraExemption).toBe(300_000);
  });

  it('caps each section and professional tax', () => {
    const r = yearlyTax({ ...old, annualProfessionalTax: 3_000, declarations: [
      { section: 'SEC_80D', amount: 120_000 }, { section: 'HOME_LOAN_24B', amount: 250_000 }, { section: 'NPS_80CCD1B', amount: 60_000 },
      { section: 'EDUCATION_LOAN_80E', amount: 90_000 }, { section: 'DONATION_80G', amount: 5_000 }, { section: 'OTHER', amount: 1_000 },
    ] });
    expect(r.professionalTax).toBe(2_500);
    expect(r.deductions).toEqual([
      { section: 'SEC_80C', claimed: 72_000, allowed: 72_000 },
      { section: 'SEC_80D', claimed: 120_000, allowed: 100_000 },
      { section: 'HOME_LOAN_24B', claimed: 250_000, allowed: 200_000 },
      { section: 'NPS_80CCD1B', claimed: 60_000, allowed: 50_000 },
      { section: 'EDUCATION_LOAN_80E', claimed: 90_000, allowed: 90_000 },
      { section: 'DONATION_80G', claimed: 5_000, allowed: 5_000 },
      { section: 'OTHER', claimed: 1_000, allowed: 1_000 },
    ]);
  });

  it('rebates up to 12,500 at 5 lakh taxable, and none above', () => {
    const plain = { ...base, regime: 'OLD' as const };
    // 5,50,000 - 50,000 = 5,00,000: tax 12,500, all rebated.
    expect(yearlyTax({ ...plain, annualGross: 550_000 })).toMatchObject({ taxableIncome: 500_000, rebate: 12_500, totalTax: 0 });
    // 5,50,000 taxable: 12,500 + 10,000 = 22,500; cess 900. No marginal relief in the old regime.
    expect(yearlyTax({ ...plain, annualGross: 600_000 })).toMatchObject({ taxOnIncome: 22_500, rebate: 0, cess: 900, totalTax: 23_400 });
  });

  it('adds 10% surcharge above 50 lakh', () => {
    // Taxable 60,00,000: 1,12,500 + 30% of 50,00,000 = 16,12,500; surcharge 1,61,250; cess 4% of 17,73,750 = 70,950.
    expect(yearlyTax({ ...base, regime: 'OLD', annualGross: 6_050_000 })).toMatchObject({ taxOnIncome: 1_612_500, surcharge: 161_250, cess: 70_950, totalTax: 1_844_700 });
  });
});

describe('monthlyTds', () => {
  it('spreads what is still owed over the months left', () => {
    // 26,000 over 12 months = 2,166.67 -> 2,167.
    expect(monthlyTds(26_000, 0, 12)).toBe(2_167);
    // 1,92,400 with 1,00,000 already deducted, 4 months left: 23,100.
    expect(monthlyTds(192_400, 100_000, 4)).toBe(23_100);
  });
  it('never goes below zero when more was deducted than owed', () => {
    expect(monthlyTds(10_000, 12_000, 3)).toBe(0);
    expect(monthlyTds(10_000, 0, 0)).toBe(10_000);
  });
});
