import {
  GST_STATES, MAX_INVOICE_NUMBER, amountInWords, buyerSnapshot, fyOf, gstinValid, invoiceDescription, invoiceNumber, sellerFromEnv, stateName, taxSplit,
} from './invoice.logic';
import { BILLING_MONTHS, PAID_PLANS, amountFor, gstSplit } from './billing.logic';

describe('GST states', () => {
  it('has the official codes 01-38 and 97, each once', () => {
    const codes = GST_STATES.map((s) => s.code);
    expect(codes).toEqual([...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')), '97']);
    expect(stateName('01')).toBe('Jammu and Kashmir');
    expect(stateName('29')).toBe('Karnataka');
    expect(stateName('36')).toBe('Telangana');
    expect(stateName('38')).toBe('Ladakh');
    expect(stateName('97')).toBe('Other Territory');
    expect(stateName('99')).toBeNull();
    expect(stateName(null)).toBeNull();
  });
});

describe('gstinValid', () => {
  it('accepts a well-formed GSTIN with a known state', () => {
    expect(gstinValid('29ABCDE1234F1Z5')).toBe(true);
    expect(gstinValid('07AAACM1234A2ZK')).toBe(true);
  });

  it('refuses bad shapes, lowercase and unknown states', () => {
    expect(gstinValid('29abcde1234f1z5')).toBe(false);
    expect(gstinValid('29ABCDE1234F1Y5')).toBe(false);
    expect(gstinValid('29ABCDE1234F0Z5')).toBe(false);
    expect(gstinValid('29ABCDE1234F1Z')).toBe(false);
    expect(gstinValid('99ABCDE1234F1Z5')).toBe(false);
    expect(gstinValid('00ABCDE1234F1Z5')).toBe(false);
    expect(gstinValid('')).toBe(false);
    expect(gstinValid(null)).toBe(false);
  });
});

describe('fyOf', () => {
  it('turns at 1 April midnight IST, not UTC', () => {
    expect(fyOf(new Date('2027-03-31T18:29:59Z'))).toBe(2026); // 31 Mar 23:59:59 IST
    expect(fyOf(new Date('2027-03-31T18:30:00Z'))).toBe(2027); // 1 Apr 00:00 IST
    expect(fyOf(new Date('2026-04-01T00:00:00Z'))).toBe(2026);
    expect(fyOf(new Date('2026-12-29T10:00:00Z'))).toBe(2026);
    expect(fyOf(new Date('2027-01-15T00:00:00Z'))).toBe(2026);
  });
});

describe('invoiceNumber', () => {
  it('is prefix/yy-yy/nnnnn and fits 16 characters', () => {
    expect(invoiceNumber('MJ', 2026, 1)).toBe('MJ/26-27/00001');
    expect(invoiceNumber('MJ', 2099, 123)).toBe('MJ/99-00/00123');
    const longest = invoiceNumber('ABCD', 2026, 99_999);
    expect(longest).toBe('ABCD/26-27/99999');
    expect(longest.length).toBeLessThanOrEqual(MAX_INVOICE_NUMBER);
    expect(longest).toMatch(/^[A-Z0-9/-]+$/);
  });

  it('refuses a number longer than GST allows', () => {
    expect(() => invoiceNumber('ABCDE', 2026, 1)).toThrow();
    expect(() => invoiceNumber('ABCD', 2026, 100_000)).toThrow();
  });
});

describe('taxSplit', () => {
  it('splits within a state into CGST and SGST', () => {
    expect(taxSplit(249_900, '29', '29')).toEqual({ taxable: 211_780, cgst: 19_060, sgst: 19_060, igst: 0, total: 249_900 });
  });

  it('charges IGST across states', () => {
    expect(taxSplit(249_900, '29', '27')).toEqual({ taxable: 211_780, cgst: 0, sgst: 0, igst: 38_120, total: 249_900 });
  });

  it('treats an unknown seller state as within the state', () => {
    expect(taxSplit(749_700, null, '27')).toMatchObject({ igst: 0 });
    expect(taxSplit(749_700, '29', null)).toMatchObject({ igst: 0 });
  });

  it('gives an odd paisa to SGST and always adds up to the total', () => {
    expect(gstSplit(125)).toEqual({ taxable: 106, gst: 19 });
    expect(taxSplit(125, '29', '29')).toEqual({ taxable: 106, cgst: 9, sgst: 10, igst: 0, total: 125 });
    for (const total of [1, 2, 3, 99, 101, 118, 119, 999, 12_345, 249_900, 1_07_98_800, 10_00_00_001]) {
      for (const [s, b] of [['29', '29'], ['29', '07']] as const) {
        const t = taxSplit(total, s, b);
        expect(t.taxable + t.cgst + t.sgst + t.igst).toBe(total);
        expect(t.total).toBe(total);
        expect(t.sgst - t.cgst).toBeGreaterThanOrEqual(0);
        expect(t.sgst - t.cgst).toBeLessThanOrEqual(1);
      }
    }
    for (const plan of PAID_PLANS) for (const m of BILLING_MONTHS) {
      const t = taxSplit(amountFor(plan, m), '29', '29');
      expect(t.taxable + t.cgst + t.sgst).toBe(amountFor(plan, m));
    }
  });
});

describe('amountInWords', () => {
  it('uses the Indian system', () => {
    expect(amountInWords(249_900)).toBe('Rupees Two Thousand Four Hundred Ninety-Nine only');
    expect(amountInWords(749_700)).toBe('Rupees Seven Thousand Four Hundred Ninety-Seven only');
    expect(amountInWords(1_07_98_800)).toBe('Rupees One Lakh Seven Thousand Nine Hundred Eighty-Eight only');
    expect(amountInWords(1_00_00_000_00)).toBe('Rupees One Crore only');
    expect(amountInWords(123_45_67_890_00)).toBe('Rupees One Hundred Twenty-Three Crore Forty-Five Lakh Sixty-Seven Thousand Eight Hundred Ninety only');
  });

  it('adds paise and handles small amounts', () => {
    expect(amountInWords(249_950)).toBe('Rupees Two Thousand Four Hundred Ninety-Nine and Fifty Paise only');
    expect(amountInWords(5)).toBe('Rupees Zero and Five Paise only');
    expect(amountInWords(0)).toBe('Rupees Zero only');
    expect(amountInWords(1_100)).toBe('Rupees Eleven only');
    expect(amountInWords(10_000_00)).toBe('Rupees Ten Thousand only');
  });
});

describe('sellerFromEnv', () => {
  it('uses defaults and is a receipt without a GSTIN', () => {
    expect(sellerFromEnv({})).toEqual({ name: 'Monja', gstin: null, address: null, stateCode: null, sac: '998314', prefix: 'MJ' });
  });

  it('takes the state from the GSTIN unless given, and ignores an invalid GSTIN', () => {
    expect(sellerFromEnv({ BILLING_SELLER_GSTIN: ' 29abcde1234f1z5 ', BILLING_SELLER_NAME: 'Monja Technologies Pvt Ltd' }))
      .toMatchObject({ gstin: '29ABCDE1234F1Z5', stateCode: '29', name: 'Monja Technologies Pvt Ltd' });
    expect(sellerFromEnv({ BILLING_SELLER_GSTIN: '29ABCDE1234F1Z5', BILLING_SELLER_STATE_CODE: '07' })).toMatchObject({ stateCode: '07' });
    expect(sellerFromEnv({ BILLING_SELLER_GSTIN: 'nonsense' })).toMatchObject({ gstin: null, stateCode: null });
    expect(sellerFromEnv({ BILLING_SELLER_STATE_CODE: '99' })).toMatchObject({ stateCode: null });
  });

  it('keeps the prefix short enough for a 16-character number', () => {
    expect(sellerFromEnv({ BILLING_INVOICE_PREFIX: 'monja-inv' }).prefix).toBe('MONJ');
    expect(sellerFromEnv({ BILLING_INVOICE_PREFIX: '***' }).prefix).toBe('MJ');
  });
});

describe('buyerSnapshot', () => {
  it('prefers billing details and takes the state from the GSTIN', () => {
    expect(buyerSnapshot({ name: 'Acme', address: 'Old St', billingName: 'Acme Pvt Ltd', billingAddress: 'New St', gstin: '27ABCDE1234F1Z5', billingStateCode: '29' }))
      .toEqual({ name: 'Acme Pvt Ltd', address: 'New St', gstin: '27ABCDE1234F1Z5', stateCode: '27' });
  });

  it('falls back to the company and the chosen state', () => {
    expect(buyerSnapshot({ name: 'Acme', address: 'Old St', billingStateCode: '29' })).toEqual({ name: 'Acme', address: 'Old St', gstin: null, stateCode: '29' });
    expect(buyerSnapshot({ name: 'Acme' })).toEqual({ name: 'Acme', address: null, gstin: null, stateCode: null });
  });
});

describe('invoiceDescription', () => {
  it('names the plan, the months and the IST end date', () => {
    expect(invoiceDescription('PRO', 3, new Date('2027-03-29T10:00:00Z'))).toBe('Monja Pro plan, 3 months (to 29 Mar 2027)');
    expect(invoiceDescription('PRO_PLUS', 1, new Date('2027-01-31T20:00:00Z'))).toBe('Monja Pro+ plan, 1 month (to 1 Feb 2027)');
    expect(invoiceDescription('PRO_MAX', 12, null)).toBe('Monja Pro Max plan, 12 months');
  });
});
