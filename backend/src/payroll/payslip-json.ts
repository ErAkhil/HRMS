import type { Prisma, TaxRegime } from '@prisma/client';

type Amount = Prisma.Decimal | number;

type StoredSlip = {
  basicSalary: Amount; hra: Amount; allowances: Amount; grossPay: Amount;
  taxDeduction: Amount; pfDeduction: Amount; otherDeductions: Amount; esiDeduction: Amount; professionalTax: Amount;
  pfEmployer: Amount; epsEmployer: Amount; esiEmployer: Amount; netPay: Amount;
  taxRegime: TaxRegime | null; taxDetail: Prisma.JsonValue | null;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * A payslip's money as numbers (Decimal serializes to a string; payslip pages do arithmetic). Payslips run before
 * statutory payroll come back as stored: taxRegime null and zero ESI, professional tax and employer PF.
 */
export function payslipAmounts(p: StoredSlip) {
  const n = {
    basicSalary: Number(p.basicSalary), hra: Number(p.hra), allowances: Number(p.allowances), grossPay: Number(p.grossPay),
    taxDeduction: Number(p.taxDeduction), pfDeduction: Number(p.pfDeduction), otherDeductions: Number(p.otherDeductions),
    esiDeduction: Number(p.esiDeduction), professionalTax: Number(p.professionalTax),
    pfEmployer: Number(p.pfEmployer), epsEmployer: Number(p.epsEmployer), esiEmployer: Number(p.esiEmployer),
    netPay: Number(p.netPay),
  };
  return {
    ...n,
    taxRegime: p.taxRegime,
    taxDetail: p.taxDetail ?? null,
    employerCost: round2(n.grossPay + n.pfEmployer + n.epsEmployer + n.esiEmployer),
  };
}
