import type { Plan } from '@prisma/client';
import { planName } from '../plan/seat-limits.logic';
import { gstSplit } from './billing.logic';

export type GstState = { code: string; name: string };

/** GST state codes as printed on GSTINs. 25 and 28 are pre-merger/pre-split codes that old records may still carry. */
export const GST_STATES: GstState[] = [
  { code: '01', name: 'Jammu and Kashmir' }, { code: '02', name: 'Himachal Pradesh' }, { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' }, { code: '05', name: 'Uttarakhand' }, { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' }, { code: '08', name: 'Rajasthan' }, { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' }, { code: '11', name: 'Sikkim' }, { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' }, { code: '14', name: 'Manipur' }, { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' }, { code: '17', name: 'Meghalaya' }, { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' }, { code: '20', name: 'Jharkhand' }, { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' }, { code: '23', name: 'Madhya Pradesh' }, { code: '24', name: 'Gujarat' },
  { code: '25', name: 'Daman and Diu (old code)' }, { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' }, { code: '28', name: 'Andhra Pradesh (old code)' }, { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' }, { code: '31', name: 'Lakshadweep' }, { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' }, { code: '34', name: 'Puducherry' }, { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' }, { code: '37', name: 'Andhra Pradesh' }, { code: '38', name: 'Ladakh' },
  { code: '97', name: 'Other Territory' },
];
export const STATE_CODES = GST_STATES.map((s) => s.code);

export function stateName(code: string | null | undefined): string | null {
  return GST_STATES.find((s) => s.code === code)?.name ?? null;
}

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function gstinValid(gstin: string | null | undefined): boolean {
  return !!gstin && GSTIN_RE.test(gstin) && stateName(gstin.slice(0, 2)) !== null;
}

const IST_OFFSET_MS = 330 * 60 * 1000;

/** The Indian financial year (1 Apr - 31 Mar, in IST) a moment falls in, by its starting year: 2026 = 2026-27. */
export function fyOf(at: Date): number {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  return ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
}

/** GST invoice numbers may be at most 16 characters of letters, digits, '-' and '/'. */
export const MAX_INVOICE_NUMBER = 16;

export function invoiceNumber(prefix: string, fy: number, seq: number): string {
  const yy = (n: number) => String(n % 100).padStart(2, '0');
  const number = `${prefix}/${yy(fy)}-${yy(fy + 1)}/${String(seq).padStart(5, '0')}`;
  if (number.length > MAX_INVOICE_NUMBER) throw new Error(`Invoice number ${number} is longer than ${MAX_INVOICE_NUMBER} characters`);
  return number;
}

export type TaxSplit = { taxable: number; cgst: number; sgst: number; igst: number; total: number };

/** Supply within the seller's state (or with the seller's state unknown) is CGST + SGST; across states it is IGST. */
export function taxSplit(totalPaise: number, sellerState: string | null, placeOfSupply: string | null): TaxSplit {
  const { taxable, gst } = gstSplit(totalPaise);
  if (!sellerState || !placeOfSupply || sellerState === placeOfSupply) {
    const cgst = Math.floor(gst / 2);
    return { taxable, cgst, sgst: gst - cgst, igst: 0, total: totalPaise };
  }
  return { taxable, cgst: 0, sgst: 0, igst: gst, total: totalPaise };
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

function belowThousand(n: number): string {
  const parts = [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', belowHundred(n % 100)];
  return parts.filter(Boolean).join(' ');
}

/** Whole number in the Indian system: crore, lakh, thousand. Crores above 99 are spelled the same way ("One Hundred Crore"). */
function indianWords(n: number): string {
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${indianWords(crore)} Crore` : '',
    lakh ? `${belowHundred(lakh)} Lakh` : '',
    thousand ? `${belowHundred(thousand)} Thousand` : '',
    rest ? belowThousand(rest) : '',
  ].filter(Boolean).join(' ');
}

export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return `Rupees ${indianWords(rupees)}${p ? ` and ${belowHundred(p)} Paise` : ''} only`;
}

export type InvoiceParty = { name: string; gstin: string | null; address: string | null; stateCode: string | null; stateName: string | null };
export type StoredParty = Omit<InvoiceParty, 'stateName'>;
export type Seller = StoredParty & { sac: string; prefix: string };

const env = (v: string | undefined) => v?.trim() || null;

/** The business selling Monja. Without a valid GSTIN documents are payment receipts, never tax invoices. */
export function sellerFromEnv(e: NodeJS.ProcessEnv = process.env): Seller {
  const raw = env(e.BILLING_SELLER_GSTIN)?.toUpperCase() ?? null;
  const gstin = gstinValid(raw) ? raw : null;
  const state = env(e.BILLING_SELLER_STATE_CODE) ?? gstin?.slice(0, 2) ?? null;
  // Room for "/yy-yy/nnnnn" (12 characters) in the 16 allowed.
  const prefix = (env(e.BILLING_INVOICE_PREFIX) ?? 'MJ').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 4) || 'MJ';
  return {
    name: env(e.BILLING_SELLER_NAME) ?? 'Monja',
    gstin,
    address: env(e.BILLING_SELLER_ADDRESS),
    stateCode: stateName(state) ? state : null,
    // SAC 998314 (IT design and development services); CA to confirm.
    sac: env(e.BILLING_SAC) ?? '998314',
    prefix,
  };
}

export type BuyerOrg = {
  name: string; address?: string | null; gstin?: string | null; billingName?: string | null; billingAddress?: string | null; billingStateCode?: string | null;
};

export function buyerSnapshot(org: BuyerOrg): StoredParty {
  const gstin = org.gstin ?? null;
  return {
    name: org.billingName ?? org.name,
    address: org.billingAddress ?? org.address ?? null,
    gstin,
    stateCode: gstin?.slice(0, 2) ?? org.billingStateCode ?? null,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "29 Mar 2027", as the day falls in IST. */
export function istDay(at: Date): string {
  const d = new Date(at.getTime() + IST_OFFSET_MS);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function invoiceDescription(plan: Plan, months: number, periodEnd: Date | null): string {
  const to = periodEnd ? ` (to ${istDay(periodEnd)})` : '';
  return `Monja ${planName(plan)} plan, ${months} month${months === 1 ? '' : 's'}${to}`;
}

