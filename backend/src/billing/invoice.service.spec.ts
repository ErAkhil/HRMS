import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { BillingInvoice, Plan } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { InvoiceService } from './invoice.service';

type Payment = { id: string; orgId: string; plan: Plan; months: number; amount: number; status: string; periodEnd: Date | null; razorpayPaymentId: string | null; paidAt: Date | null; createdAt: Date };
type Org = { id: string; name: string; address: string | null; gstin: string | null; billingName: string | null; billingAddress: string | null; billingStateCode: string | null };

const PAID_AT = new Date('2026-12-29T10:00:00Z');
const user = (orgId = 'org1'): JwtPayload => ({ sub: 'u1', email: 'hr@acme.com', role: 'HR_ADMIN', orgId, orgName: 'Acme', plan: 'PRO', employeeId: 'e1', tv: 0 });
const payment = (over: Partial<Payment> = {}): Payment => ({
  id: 'bp1', orgId: 'org1', plan: 'PRO', months: 3, amount: 749_700, status: 'PAID', periodEnd: new Date('2027-03-29T10:00:00Z'),
  razorpayPaymentId: 'pay_1', paidAt: PAID_AT, createdAt: PAID_AT, ...over,
});
const sql = (call: unknown) => ((call as unknown[])[0] as TemplateStringsArray).join('?');

function setup(opts: { payments?: Payment[]; invoices?: Partial<BillingInvoice>[]; org?: Partial<Org> } = {}) {
  const org: Org = { id: 'org1', name: 'Acme', address: 'MG Road, Bengaluru', gstin: null, billingName: null, billingAddress: null, billingStateCode: null, ...opts.org };
  const payments = opts.payments ?? [payment()];
  const invoices = (opts.invoices ?? []) as BillingInvoice[];
  const db = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([]),
    organization: {
      findUnique: jest.fn((a: { where: { id: string } }) => Promise.resolve(a.where.id === org.id ? { ...org } : null)),
      update: jest.fn((a: { data: Partial<Org> }) => { Object.assign(org, a.data); return Promise.resolve(org); }),
    },
    billingPayment: {
      findFirst: jest.fn((a: { where: { id: string; orgId: string; status: string } }) => {
        const p = payments.find((x) => x.id === a.where.id && x.orgId === a.where.orgId && x.status === a.where.status);
        return Promise.resolve(p ? { ...p, invoice: invoices.find((i) => i.paymentId === p.id) ?? null } : null);
      }),
    },
    billingInvoice: {
      aggregate: jest.fn((a: { where: { fy: number } }) => {
        const seqs = invoices.filter((i) => i.fy === a.where.fy).map((i) => i.seq);
        return Promise.resolve({ _max: { seq: seqs.length ? Math.max(...seqs) : null } });
      }),
      findUnique: jest.fn((a: { where: { paymentId: string } }) => Promise.resolve(invoices.find((i) => i.paymentId === a.where.paymentId) ?? null)),
      create: jest.fn((a: { data: Omit<BillingInvoice, 'id' | 'createdAt'> }) => {
        const inv = { ...a.data, id: `inv${invoices.length + 1}`, createdAt: new Date() };
        invoices.push(inv);
        return Promise.resolve(inv);
      }),
    },
  };
  const prisma = { ...db, $transaction: jest.fn((fn: (tx: typeof db) => Promise<unknown>) => fn(db)) };
  const service = new InvoiceService(prisma as unknown as PrismaService);
  return { service, prisma, db, invoices, org };
}

const ENV = { ...process.env };
beforeEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith('BILLING_')) delete process.env[k];
  process.env.BILLING_SELLER_GSTIN = '29ABCDE1234F1Z5';
  process.env.BILLING_SELLER_NAME = 'Monja Technologies';
});
afterAll(() => { process.env = ENV; });

describe('issue', () => {
  it('takes the series lock first and numbers from the highest seq of the year', async () => {
    const { service, db, invoices } = setup({ invoices: [{ fy: 2026, seq: 7, paymentId: 'old' }, { fy: 2025, seq: 40, paymentId: 'older' }] });
    const inv = await service.issue(db as never, { id: 'bp1', orgId: 'org1', amount: 749_700 }, PAID_AT);
    expect(sql(db.$executeRaw.mock.calls[0])).toContain("pg_advisory_xact_lock(hashtext('billing_invoices'))");
    expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(db.billingInvoice.aggregate.mock.invocationCallOrder[0]);
    expect(inv).toMatchObject({ fy: 2026, seq: 8, number: 'MJ/26-27/00008', issuedAt: PAID_AT, sac: '998314' });
    const next = await service.issue(db as never, { id: 'bp2', orgId: 'org1', amount: 249_900 }, PAID_AT);
    expect(next.number).toBe('MJ/26-27/00009');
    expect(invoices).toHaveLength(4);
  });

  it('starts a new series in a new financial year', async () => {
    const { service, db } = setup({ invoices: [{ fy: 2026, seq: 7, paymentId: 'old' }] });
    const inv = await service.issue(db as never, { id: 'bp1', orgId: 'org1', amount: 249_900 }, new Date('2027-03-31T18:30:00Z'));
    expect(inv).toMatchObject({ fy: 2027, seq: 1, number: 'MJ/27-28/00001' });
  });

  it('snapshots seller and buyer and charges CGST+SGST within the state', async () => {
    const { service, db } = setup({ org: { billingStateCode: '29' } });
    const inv = await service.issue(db as never, { id: 'bp1', orgId: 'org1', amount: 749_700 }, PAID_AT);
    expect(inv.seller).toEqual({ name: 'Monja Technologies', gstin: '29ABCDE1234F1Z5', address: null, stateCode: '29' });
    expect(inv.buyer).toEqual({ name: 'Acme', address: 'MG Road, Bengaluru', gstin: null, stateCode: '29' });
    expect(inv).toMatchObject({ placeOfSupply: '29', taxable: 635_339, cgst: 57_180, sgst: 57_181, igst: 0, total: 749_700 });
  });

  it('charges IGST to a buyer in another state, taken from its GSTIN', async () => {
    const { service, db } = setup({ org: { gstin: '27AAACA1234A1Z5', billingName: 'Acme Pvt Ltd', billingStateCode: '29' } });
    const inv = await service.issue(db as never, { id: 'bp1', orgId: 'org1', amount: 749_700 }, PAID_AT);
    expect(inv).toMatchObject({ placeOfSupply: '27', cgst: 0, sgst: 0, igst: 114_361, total: 749_700 });
    expect(inv.buyer).toMatchObject({ name: 'Acme Pvt Ltd', gstin: '27AAACA1234A1Z5', stateCode: '27' });
  });

  it('places supply in the seller state when the buyer gave none', async () => {
    const { service, db } = setup();
    expect(await service.issue(db as never, { id: 'bp1', orgId: 'org1', amount: 249_900 }, PAID_AT)).toMatchObject({ placeOfSupply: '29', igst: 0 });
  });
});

describe('forPayment', () => {
  it('issues an invoice for an older PAID payment once, dated when it was paid', async () => {
    const { service, prisma, invoices } = setup();
    const first = await service.forPayment(user(), 'bp1');
    expect(first).toMatchObject({
      number: 'MJ/26-27/00001', issuedAt: PAID_AT.toISOString(), isTaxInvoice: true, paymentId: 'bp1',
      description: 'Monja Pro plan, 3 months (to 29 Mar 2027)', placeOfSupply: { code: '29', name: 'Karnataka' },
      seller: { name: 'Monja Technologies', stateName: 'Karnataka' }, buyer: { name: 'Acme', stateCode: null, stateName: null },
      total: 749_700, gstPercent: 18, reverseCharge: false, razorpayPaymentId: 'pay_1', paidAt: PAID_AT.toISOString(),
      amountInWords: 'Rupees Seven Thousand Four Hundred Ninety-Seven only',
    });
    expect(sql(prisma.$queryRaw.mock.calls[0])).toContain('FOR UPDATE');
    const again = await service.forPayment(user(), 'bp1');
    expect(again.number).toBe(first.number);
    expect(invoices).toHaveLength(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not issue a second one when another request issued it first', async () => {
    const { service, prisma, invoices } = setup();
    prisma.billingPayment.findFirst.mockImplementationOnce(() => Promise.resolve({ ...payment(), invoice: null }));
    invoices.push({ id: 'inv9', paymentId: 'bp1', number: 'MJ/26-27/00004', fy: 2026, seq: 4, issuedAt: PAID_AT, seller: {}, buyer: {}, placeOfSupply: '29', sac: '998314', taxable: 1, cgst: 0, sgst: 0, igst: 0, total: 1 } as unknown as BillingInvoice);
    expect((await service.forPayment(user(), 'bp1')).number).toBe('MJ/26-27/00004');
    expect(prisma.billingInvoice.create).not.toHaveBeenCalled();
  });

  it("answers 404 for another company's payment and for an unpaid one", async () => {
    const { service, prisma } = setup({ payments: [payment(), payment({ id: 'bp2', status: 'CREATED', paidAt: null })] });
    await expect(service.forPayment(user('org2'), 'bp1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.forPayment(user(), 'bp2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.forPayment(user(), 'nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.billingInvoice.create).not.toHaveBeenCalled();
  });

  it('is a payment receipt when no seller GSTIN is set', async () => {
    delete process.env.BILLING_SELLER_GSTIN;
    const { service } = setup();
    expect(await service.forPayment(user(), 'bp1')).toMatchObject({ isTaxInvoice: false, seller: { gstin: null, name: 'Monja Technologies' } });
  });
});

describe('billing details', () => {
  it('returns the company details and the state list', async () => {
    const { service } = setup({ org: { billingName: 'Acme Pvt Ltd' } });
    const d = await service.details(user());
    expect(d).toMatchObject({ billingName: 'Acme Pvt Ltd', orgName: 'Acme', orgAddress: 'MG Road, Bengaluru', gstin: null, billingStateCode: null });
    expect(d.states).toContainEqual({ code: '29', name: 'Karnataka' });
  });

  it('sets the state from a GSTIN, over any state sent', async () => {
    const { service, org } = setup();
    const d = await service.updateDetails(user(), { gstin: '27AAACA1234A1Z5', billingStateCode: '29', billingName: 'Acme Pvt Ltd' });
    expect(d).toMatchObject({ gstin: '27AAACA1234A1Z5', billingStateCode: '27', billingName: 'Acme Pvt Ltd' });
    await service.updateDetails(user(), { billingStateCode: '29' });
    expect(org.billingStateCode).toBe('27');
  });

  it('clears with null, keeps what is left out, and lets the state be chosen without a GSTIN', async () => {
    const { service, org } = setup({ org: { gstin: '27AAACA1234A1Z5', billingStateCode: '27', billingAddress: 'Pune' } });
    await service.updateDetails(user(), { gstin: null, billingStateCode: '29' });
    expect(org).toMatchObject({ gstin: null, billingStateCode: '29', billingAddress: 'Pune' });
  });

  it('refuses a GSTIN with an unknown state code', async () => {
    const { service, prisma } = setup();
    await expect(service.updateDetails(user(), { gstin: '99AAACA1234A1Z5' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.organization.update).not.toHaveBeenCalled();
  });
});
