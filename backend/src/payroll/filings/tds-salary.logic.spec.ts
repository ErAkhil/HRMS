import { salaryFigures, salaryFile, type SalaryPerson } from './tds-salary.logic';

const slip = (year: number, month: number) => ({
  grossPay: 150_000, otherDeductions: 0, basicSalary: 100_000, hra: 40_000, taxDeduction: 12_567, pfDeduction: 1800,
  esiDeduction: 0, professionalTax: 0, payrollRun: { year, month },
});
const year = [4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => slip(2026, m)).concat([1, 2, 3].map((m) => slip(2027, m)));

const person = (over: Partial<SalaryPerson> = {}): SalaryPerson => ({
  employeeCode: 'E001', name: 'Ravi Kumar', pan: 'ABCDE1234F', startDate: '2020-01-01', endDate: null,
  payslips: year, prior: null, declarations: [], regime: null, ...over,
});

describe('Annexure II', () => {
  it('uses the Form 16 figures: new regime, 18 lakh', () => {
    // 18,00,000 - 75,000 = 17,25,000: tax 1,45,000, cess 5,800, total 1,50,800; TDS 12 x 12,567 = 1,50,804.
    const f = salaryFigures(2026, person());
    expect(f).toMatchObject({
      period: { from: '2026-04-01', to: '2027-03-31' }, regime: 'NEW', gross: 1_800_000, previousIncome: 0, standardDeduction: 75_000,
      grossTotalIncome: 1_725_000, chapterVIA: 0, taxableIncome: 1_725_000, tax: 145_000, rebate: 0, cess: 5800, totalTax: 150_800,
      tdsHere: 150_804, tdsBefore: 0, totalTds: 150_804, shortfall: -4,
    });
  });

  it('keeps the earlier employer apart and counts the old regime', () => {
    const f = salaryFigures(2026, person({
      startDate: '2026-12-01', payslips: [slip(2026, 12), slip(2027, 1), slip(2027, 2), slip(2027, 3)],
      prior: { gross: 1_200_000, tds: 50_000, pf: 0, professionalTax: 0, note: null }, regime: { regime: 'OLD' },
    }));
    expect(f).toMatchObject({ period: { from: '2026-12-01' }, regime: 'OLD', gross: 600_000, previousIncome: 1_200_000, tdsHere: 50_268, tdsBefore: 50_000 });
  });

  it('writes one row per person with a PAN and notes the category', () => {
    const file = salaryFile(2026, [person(), person({ employeeCode: 'E002', name: 'No Pan', pan: null })], []);
    expect(file.fileName).toBe('24Q-FY2026-27-Q4-salary.csv');
    expect(file.rows).toBe(1);
    expect(file.content.split('\r\n')[1]).toBe(
      '"ABCDE1234F","Ravi Kumar","G","01/04/2026","31/03/2027","N","1800000.00","0.00","75000.00","0.00","0.00","1725000.00","0.00",'
      + '"1725000.00","145000.00","0.00","0.00","5800.00","150800.00","150804.00","0.00","150804.00","-4.00"',
    );
    expect(file.warnings.map((w) => w.employeeCode)).toEqual(['', 'E002']);
  });
});
