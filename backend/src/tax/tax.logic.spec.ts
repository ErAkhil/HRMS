import {
  approvedDeclarations,
  canChangeRegime,
  employmentPeriod,
  estimateMonth,
  form16Months,
  fyQuarter,
  fyRunFilter,
  quarterTds,
  regimeChangeRefusal,
  regimeCutoffDay,
  regimeOf,
  rentFields,
  reviewDecision,
  settleApproved,
  toDeclaration,
  toPriorIncome,
  yearTotals,
} from './tax.logic';

const slip = (year: number, month: number, gross: number, over: Partial<Record<string, number>> = {}) => ({
  grossPay: gross,
  otherDeductions: over.other ?? 0,
  basicSalary: gross / 2,
  hra: gross / 5,
  taxDeduction: over.tds ?? 0,
  pfDeduction: over.pf ?? 0,
  esiDeduction: over.esi ?? 0,
  professionalTax: over.pt ?? 0,
  payrollRun: { year, month },
});

describe('regime cutoff', () => {
  it('puts April to December cutoffs in the starting year and January to March in the next', () => {
    expect(regimeCutoffDay(2026, '04-30')).toBe('2026-04-30');
    expect(regimeCutoffDay(2026, '12-31')).toBe('2026-12-31');
    expect(regimeCutoffDay(2026, '01-15')).toBe('2027-01-15');
  });

  it('allows one change up to and including the cutoff day', () => {
    expect(canChangeRegime('2026-04-30', 2026, '04-30', 0)).toBe(true);
    expect(canChangeRegime('2026-05-01', 2026, '04-30', 0)).toBe(false);
    expect(canChangeRegime('2026-04-10', 2026, '04-30', 1)).toBe(false);
  });

  it('explains why a change is refused', () => {
    expect(regimeChangeRefusal('2026-04-10', 2026, '04-30', 0)).toBeNull();
    expect(regimeChangeRefusal('2026-04-10', 2026, '04-30', 1)).toMatch(/already changed/);
    expect(regimeChangeRefusal('2026-12-29', 2026, '04-30', 0)).toMatch(/until 2026-04-30/);
  });

  it('treats no choice as the new regime', () => {
    expect(regimeOf(null)).toBe('NEW');
    expect(regimeOf({ regime: 'OLD' })).toBe('OLD');
  });
});

describe('financial year months', () => {
  it('groups months into FY quarters', () => {
    expect([4, 6, 7, 9, 10, 12, 1, 3].map(fyQuarter)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('selects runs from April of the year to March of the next', () => {
    expect(fyRunFilter(2026)).toEqual({ OR: [{ year: 2026, month: { gte: 4 } }, { year: 2027, month: { lte: 3 } }] });
  });

  it('clips the period to the employment', () => {
    expect(employmentPeriod('2026-04-01', '2027-03-31', '2025-01-01', null)).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(employmentPeriod('2026-04-01', '2027-03-31', '2026-07-15', '2026-12-31')).toEqual({ from: '2026-07-15', to: '2026-12-31' });
  });
});

describe('declarations', () => {
  const row = {
    id: 'd1', fy: 2026, section: 'SEC_80C' as const, amount: '150000.00', approvedAmount: null, status: 'SUBMITTED' as const,
    description: null, metroCity: null, landlordPan: null, documentId: 'doc1', document: { name: 'PPF receipt' },
    reviewNote: null, reviewedAt: null, createdAt: new Date('2026-12-01T00:00:00Z'),
  };

  it('returns numbers and the proof name', () => {
    expect(toDeclaration(row)).toMatchObject({ amount: 150000, approvedAmount: null, documentName: 'PPF receipt' });
    expect(toDeclaration({ ...row, document: null, approvedAmount: '1000' })).toMatchObject({ approvedAmount: 1000, documentName: null });
  });

  it('counts only approved amounts', () => {
    expect(
      approvedDeclarations([
        { section: 'SEC_80C', status: 'APPROVED', approvedAmount: 100000, metroCity: null },
        { section: 'SEC_80D', status: 'SUBMITTED', approvedAmount: null, metroCity: null },
        { section: 'RENT_HRA', status: 'REJECTED', approvedAmount: null, metroCity: true },
        { section: 'OTHER', status: 'APPROVED', approvedAmount: 0, metroCity: null },
      ]),
    ).toEqual([{ section: 'SEC_80C', amount: 100000, metroCity: null }]);
  });

  it('keeps rent fields only on rent', () => {
    expect(rentFields('RENT_HRA', undefined, 'ABCDE1234F')).toEqual({ metroCity: false, landlordPan: 'ABCDE1234F' });
    expect(rentFields('SEC_80C', true, 'ABCDE1234F')).toEqual({ metroCity: null, landlordPan: null });
  });

  it('approves the full claim by default and never more than it', () => {
    expect(settleApproved(5000, undefined)).toBe(5000);
    expect(settleApproved(5000, 3000)).toBe(3000);
    expect(() => settleApproved(5000, 6000)).toThrow(RangeError);
  });
});

describe('form 16 figures', () => {
  const slips = [slip(2027, 1, 100000, { tds: 5000, pf: 1800 }), slip(2026, 4, 100000, { other: 10000, tds: 4000, pf: 1800, pt: 200 }), slip(2026, 10, 100000, { esi: 0 })];

  it('orders months through the FY and takes gross after unpaid-leave deductions', () => {
    const months = form16Months(slips);
    expect(months.map((m) => `${m.year}-${m.month}`)).toEqual(['2026-4', '2026-10', '2027-1']);
    expect(months[0]).toMatchObject({ gross: 90000, tds: 4000, pf: 1800, professionalTax: 200 });
  });

  it('adds earlier income to the year totals', () => {
    const prior = toPriorIncome({ gross: '200000', tds: '10000', pf: '3600', professionalTax: '0', note: null });
    expect(yearTotals(form16Months(slips), prior)).toEqual({ gross: 490000, basic: 145000, hra: 58000, tds: 19000, pf: 7200, professionalTax: 200 });
    expect(yearTotals([], null)).toEqual({ gross: 0, basic: 0, hra: 0, tds: 0, pf: 0, professionalTax: 0 });
  });

  it('sums TDS by quarter', () => {
    expect(quarterTds(form16Months(slips))).toEqual([{ q: 1, tds: 4000 }, { q: 2, tds: 0 }, { q: 3, tds: 0 }, { q: 4, tds: 5000 }]);
  });
});

describe('estimate month', () => {
  it('projects from this month in the current FY', () => {
    expect(estimateMonth(2026, '2026-12-29', [], null)).toEqual({ year: 2026, month: 12 });
  });

  it('moves past months already paid', () => {
    expect(estimateMonth(2026, '2026-12-29', [4, 5, 12], null)).toEqual({ year: 2027, month: 1 });
    expect(estimateMonth(2026, '2027-03-10', [3], null)).toBeNull();
  });

  it('starts a future FY in April and has nothing to project for a past FY', () => {
    expect(estimateMonth(2027, '2026-12-29', [], null)).toEqual({ year: 2027, month: 4 });
    expect(estimateMonth(2025, '2026-12-29', [], null)).toBeNull();
  });

  it('stops for someone who has left', () => {
    expect(estimateMonth(2026, '2026-12-29', [], '2026-11-30')).toBeNull();
    expect(estimateMonth(2026, '2026-12-29', [], '2026-12-15')).toEqual({ year: 2026, month: 12 });
  });
});

describe('review decision', () => {
  it('approves with the settled amount and rejects only with a reason', () => {
    expect(reviewDecision(5000, 'APPROVED', undefined, ' ok ')).toEqual({ approvedAmount: 5000, note: 'ok' });
    expect(reviewDecision(5000, 'REJECTED', 100, 'No receipt')).toEqual({ approvedAmount: null, note: 'No receipt' });
    expect(() => reviewDecision(5000, 'REJECTED', undefined, ' ')).toThrow(RangeError);
  });
});
