import { monthlyPay } from './payroll.logic';
import { statutoryPay, type EarlierSlip, type StatutoryPayInput } from './statutory-pay.logic';
import { DEFAULT_SETTINGS } from './statutory/contributions.logic';

const input = (over: Partial<StatutoryPayInput> = {}): StatutoryPayInput => ({
  year: 2026, month: 4, annualSalary: 1_800_000, currentAnnualSalary: 1_800_000,
  days: { working: 20, employed: 20, unpaid: 0 }, endDate: null, settings: DEFAULT_SETTINGS,
  location: null, regime: 'NEW', declarations: [], earlier: [], prior: null, ...over,
});

const slip = (month: number, over: Partial<EarlierSlip> = {}): EarlierSlip => ({
  year: month >= 4 ? 2026 : 2027, month, grossPay: 150_000, otherDeductions: 0, basicSalary: 100_000, hra: 40_000,
  pfDeduction: 1800, professionalTax: 0, taxDeduction: 12_567, esiDeduction: 0, statutory: true, ...over,
});

describe('statutoryPay', () => {
  it('works a full new-regime month at 18 lakh a year', () => {
    // Gross 1,50,000; basic 1,00,000; PF on the 15,000 ceiling: 1,800 / EPF 550 / EPS 1,250. No ESI (wages > 21,000).
    // Year 18,00,000 - 75,000 = 17,25,000 taxable: 1,20,000 + 20% of 1,25,000 = 1,45,000; cess 5,800; 1,50,800 / 12 = 12,567.
    const p = statutoryPay(input());
    expect(p).toMatchObject({
      basicSalary: 100_000, hra: 40_000, allowances: 10_000, grossPay: 150_000, pfDeduction: 1800, pfEmployer: 550, epsEmployer: 1250,
      esiDeduction: 0, esiEmployer: 0, professionalTax: 0, taxDeduction: 12_567, taxRegime: 'NEW', netPay: 135_633,
    });
    expect(p.taxDetail).toMatchObject({ fy: 2026, monthsLeft: 12, futureMonths: 11, projected: { gross: 1_800_000 }, tdsDue: 12_567 });
    expect(p.taxDetail.breakdown.totalTax).toBe(150_800);
    expect(p.taxDetail.days).toEqual({ calendar: 30, employed: 30, paid: 30, ncp: 0 });
  });

  it('counts calendar days for a joiner by the share of working days employed', () => {
    // August 2026: 31 days; employed 10 of 20 working days -> 15.5 -> 16 days, 2 of them unpaid -> 12.8 -> 13 paid.
    const p = statutoryPay(input({ month: 8, days: { working: 20, employed: 10, unpaid: 2 } }));
    expect(p.taxDetail.days).toEqual({ calendar: 31, employed: 16, paid: 13, ncp: 3 });
  });

  it('keeps the old basic, HRA and allowances by default', () => {
    const old = monthlyPay(987_654);
    expect(statutoryPay(input({ annualSalary: 987_654 }))).toMatchObject({ basicSalary: old.basicSalary, hra: old.hra, allowances: old.allowances, grossPay: old.grossPay });
  });

  it('charges ESI and professional tax for a 20,000 a month employee', () => {
    // Basic 13,333.34 is under the PF ceiling: PF 1,600, EPS 8.33% = 1,110.67 -> 1,111, EPF 489.
    // ESI 0.75% = 150 and 3.25% = 650. PT 200 (August). Tax nil on 2,40,000. Net 20,000 - 1,600 - 150 - 200.
    const p = statutoryPay(input({ month: 8, annualSalary: 240_000, currentAnnualSalary: 240_000, location: { ptMonthly: 200, ptFebruary: 300 } }));
    expect(p).toMatchObject({ basicSalary: 13_333.34, pfDeduction: 1600, epsEmployer: 1111, pfEmployer: 489, esiDeduction: 150, esiEmployer: 650,
      professionalTax: 200, taxDeduction: 0, netPay: 18_050 });
    expect(statutoryPay(input({ year: 2027, month: 2, annualSalary: 240_000, location: { ptMonthly: 200, ptFebruary: 300 } })).professionalTax).toBe(300);
  });

  it('keeps ESI for the rest of the contribution period after a raise, and only then', () => {
    // 35,000 a month: basic 23,333 is above 21,000, so on its own no ESI.
    const raised = { month: 8, annualSalary: 420_000, currentAnnualSalary: 420_000 };
    expect(statutoryPay(input(raised)).esiDeduction).toBe(0);
    // Covered in July: 0.75% of 35,000 = 262.50 -> 263; 3.25% = 1,137.50 -> 1,138.
    expect(statutoryPay(input({ ...raised, earlier: [slip(7, { esiDeduction: 150 })] }))).toMatchObject({ esiDeduction: 263, esiEmployer: 1138 });
    expect(statutoryPay(input({ ...raised, earlier: [slip(7, { esiDeduction: 0 })] })).esiDeduction).toBe(0);
    // A payslip from before statutory payroll says nothing about coverage.
    expect(statutoryPay(input({ ...raised, month: 8, annualSalary: 240_000, earlier: [slip(7, { esiDeduction: 0, statutory: false })] })).esiDeduction).toBe(150);
    // September's coverage does not carry into October, a new period.
    expect(statutoryPay(input({ ...raised, month: 10, earlier: [slip(9, { esiDeduction: 150 })] })).esiDeduction).toBe(0);
  });

  it('deducts unpaid leave as before and takes PF on what is earned', () => {
    // 5 of 20 days unpaid: other 37,500; earned 1,12,500; earned basic 75,000, PF still capped at 15,000.
    const p = statutoryPay(input({ days: { working: 20, employed: 20, unpaid: 5 } }));
    expect(p).toMatchObject({ grossPay: 150_000, otherDeductions: 37_500, pfDeduction: 1800 });
    expect(p.taxDetail.thisMonthGross).toBe(112_500);
    // April has 30 days: a quarter unpaid is 22.5 -> 23 paid days (rounded), 7 not paid.
    expect(p.taxDetail.days).toEqual({ calendar: 30, employed: 30, paid: 23, ncp: 7 });
    expect(p.netPay).toBe(112_500 - 1800 - p.taxDeduction);
  });

  it('counts earlier payslips of the year and tax already deducted', () => {
    // December: 8 months paid at 1,50,000 with 12,567 TDS each = 1,00,536. Year still 18,00,000 -> 1,50,800.
    // Left 50,264 over December to March = 12,566.
    const p = statutoryPay(input({ month: 12, earlier: [4, 5, 6, 7, 8, 9, 10, 11].map((m) => slip(m)) }));
    expect(p.taxDetail).toMatchObject({ monthsLeft: 4, futureMonths: 3, paidBefore: { gross: 1_200_000, tds: 100_536 }, projected: { gross: 1_800_000 } });
    expect(p.taxDeduction).toBe(12_566);
  });

  it('counts pay and tax from before the person joined (prior income)', () => {
    // 12,00,000 elsewhere with 50,000 TDS, then December-March at 1,50,000: year 18,00,000, tax 1,50,800.
    // (1,50,800 - 50,000) / 4 = 25,200.
    const p = statutoryPay(input({ month: 12, prior: { gross: 1_200_000, tds: 50_000, pf: 0, professionalTax: 0 } }));
    expect(p.taxDeduction).toBe(25_200);
  });

  it('ignores payslips from another financial year or from later months', () => {
    const p = statutoryPay(input({ month: 5, earlier: [slip(3, { year: 2026 }), slip(6)] }));
    expect(p.taxDetail.paidBefore).toEqual({ gross: 0, tds: 0 });
  });

  it('uses approved declarations in the old regime', () => {
    // 12 lakh a year; basic 66,666.66 a month (7,99,999.92 a year), HRA 26,666.67 (3,20,000.04).
    // HRA exemption min(3,20,000, 2,40,000 rent - 80,000, 40% of basic) = 1,60,000. Standard deduction 50,000.
    // 80C 50,000 + PF 21,600 = 71,600. Taxable 12,00,000 - 1,60,000 - 50,000 - 71,600 = 9,18,400.
    // Tax 12,500 + 20% of 4,18,400 (83,680) = 96,180; cess 3,847.20 -> 3,847; 1,00,027 / 12 = 8,335.58 -> 8,336.
    const p = statutoryPay(input({ annualSalary: 1_200_000, currentAnnualSalary: 1_200_000, regime: 'OLD',
      declarations: [{ section: 'RENT_HRA', amount: 240_000, metroCity: false }, { section: 'SEC_80C', amount: 50_000 }] }));
    expect(p.taxDetail.breakdown).toMatchObject({ hraExemption: 160_000, taxableIncome: 918_400, totalTax: 100_027 });
    expect(p).toMatchObject({ taxRegime: 'OLD', taxDeduction: 8_336, netPay: 89_864 });
  });

  it('projects a leaver only up to the leaving month', () => {
    const p = statutoryPay(input({ endDate: '2026-06-15' }));
    expect(p.taxDetail).toMatchObject({ monthsLeft: 3, futureMonths: 2, projected: { gross: 450_000 } });
    expect(p.taxDeduction).toBe(0);
  });

  it('never deducts more tax than the month leaves, and nothing from a fully unpaid month', () => {
    const p = statutoryPay(input({ month: 12, days: { working: 20, employed: 20, unpaid: 20 }, prior: { gross: 1_200_000, tds: 0, pf: 0, professionalTax: 0 }, location: { ptMonthly: 200, ptFebruary: null } }));
    expect(p.taxDetail.tdsDue).toBeGreaterThan(0);
    expect(p).toMatchObject({ taxDeduction: 0, pfDeduction: 0, professionalTax: 0, esiDeduction: 0, netPay: 0 });
  });
});
