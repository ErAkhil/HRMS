import { createHmac } from 'node:crypto';
import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { PlanService } from '../plan/plan.service';
import type { EventsGateway } from '../events/events.gateway';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { BillingService } from './billing.service';
import { BillingApplyService } from './billing-apply.service';
import { RazorpayClient } from './razorpay.client';
import { InvoiceService } from './invoice.service';
import { addMonths } from './billing.logic';

const SECRET = 'key_secret';
const HOOK_SECRET = 'hook_secret';
const NOW = new Date('2026-12-29T10:00:00Z');
const sign = (data: string | Buffer, secret = SECRET) => createHmac('sha256', secret).update(data).digest('hex');

type Row = { id: string; orgId: string; plan: Plan; months: number; amount: number; currency: string; status: string; razorpayOrderId: string; createdById: string; periodEnd?: Date | null };

const user = (orgId = 'org1'): JwtPayload => ({ sub: 'u1', email: 'hr@acme.com', role: 'HR_ADMIN', orgId, orgName: 'Acme', plan: 'BASIC', employeeId: 'e1', tv: 0 });

function setup(opts: { orgPlan?: Plan; subStatus?: string; active?: number; rows?: Row[] } = {}) {
  const org = { plan: opts.orgPlan ?? 'BASIC', name: 'Acme' };
  const rows: Row[] = opts.rows ?? [];
  const sub = opts.subStatus ? { plan: org.plan, status: opts.subStatus, currentPeriodEnd: NOW } : null;
  const byOrder = (id: string) => rows.find((r) => r.razorpayOrderId === id);
  const invoices: { paymentId: string; fy: number; seq: number; number: string }[] = [];
  const db = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn((sql: TemplateStringsArray, id: string) => Promise.resolve(sql.join('').includes('billing_payments') ? [byOrder(id)].filter(Boolean).map((r) => ({ ...r })) : [{ id }])),
    organization: {
      findUnique: jest.fn().mockResolvedValue(org),
      update: jest.fn((a: { data: { plan: Plan } }) => { org.plan = a.data.plan; return Promise.resolve(org); }),
    },
    subscription: { findUnique: jest.fn().mockResolvedValue(sub), upsert: jest.fn().mockResolvedValue({}) },
    employee: { count: jest.fn().mockResolvedValue(opts.active ?? 5), findFirst: jest.fn().mockResolvedValue({ firstName: 'Hema', lastName: 'Rao', phone: '9999999999' }) },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'hr@acme.com' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    billingInvoice: {
      aggregate: jest.fn(() => Promise.resolve({ _max: { seq: invoices.length ? Math.max(...invoices.map((i) => i.seq)) : null } })),
      create: jest.fn((a: { data: (typeof invoices)[number] }) => { invoices.push(a.data); return Promise.resolve(a.data); }),
    },
    billingPayment: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(rows.length),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn((a: { where: { razorpayOrderId: string } }) => Promise.resolve(byOrder(a.where.razorpayOrderId) ?? null)),
      create: jest.fn((a: { data: Omit<Row, 'id' | 'status'> }) => { rows.push({ ...a.data, id: `bp${rows.length}`, status: 'CREATED' }); return Promise.resolve({}); }),
      update: jest.fn((a: { where: { id: string }; data: Partial<Row> }) => { Object.assign(rows.find((r) => r.id === a.where.id)!, a.data); return Promise.resolve({}); }),
      updateMany: jest.fn((a: { where: { razorpayOrderId: string; status: string }; data: Partial<Row> }) => {
        const r = byOrder(a.where.razorpayOrderId);
        if (!r || r.status !== a.where.status) return Promise.resolve({ count: 0 });
        Object.assign(r, a.data);
        return Promise.resolve({ count: 1 });
      }),
    },
  };
  const prisma = { ...db, $transaction: jest.fn((fn: (tx: typeof db) => Promise<unknown>) => fn(db)) };
  const plans = { invalidate: jest.fn() };
  const events = { emitToOrg: jest.fn() };
  const invoiceService = new InvoiceService(prisma as unknown as PrismaService);
  const apply = new BillingApplyService(prisma as unknown as PrismaService, plans as unknown as PlanService, events as unknown as EventsGateway, invoiceService);
  const service = new BillingService(prisma as unknown as PrismaService, new RazorpayClient(), apply);
  return { service, apply, prisma, rows, org, plans, events, invoices };
}

const row = (over: Partial<Row> = {}): Row => ({
  id: 'bp1', orgId: 'org1', plan: 'PRO', months: 1, amount: 249_900, currency: 'INR', status: 'CREATED', razorpayOrderId: 'order_A', createdById: 'u1', ...over,
});

const fetchMock = jest.fn();
const ENV = { ...process.env };

beforeEach(() => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_abc';
  process.env.RAZORPAY_KEY_SECRET = SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = HOOK_SECRET;
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ id: 'order_A', amount: 749_700, currency: 'INR', status: 'created' }) });
  global.fetch = fetchMock;
});
afterAll(() => { process.env = ENV; });

describe('without keys', () => {
  beforeEach(() => { delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; });

  it('reports payments off and refuses orders and verification with 503', async () => {
    const { service } = setup();
    expect(await service.status(user())).toMatchObject({ enabled: false, keyId: null });
    await expect(service.createOrder({ plan: 'PRO', months: 1 }, user())).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.verify({ orderId: 'order_A', paymentId: 'pay_1', signature: sign('order_A|pay_1') }, user())).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('createOrder', () => {
  it('charges the backend price for the months chosen and records the order', async () => {
    const { service, rows } = setup();
    const res = await service.createOrder({ plan: 'PRO', months: 3 }, user());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from(`rzp_test_abc:${SECRET}`).toString('base64')}`);
    expect(JSON.parse(init.body as string)).toMatchObject({ amount: 749_700, currency: 'INR', notes: { orgId: 'org1', plan: 'PRO', months: '3' } });
    expect(res).toMatchObject({ orderId: 'order_A', amount: 749_700, keyId: 'rzp_test_abc', companyName: 'Acme', prefill: { name: 'Hema Rao', email: 'hr@acme.com' } });
    expect(rows[0]).toMatchObject({ orgId: 'org1', plan: 'PRO', months: 3, amount: 749_700, status: 'CREATED' });
  });

  it('refuses a downgrade and a plan smaller than the company, before calling Razorpay', async () => {
    await expect(setup({ orgPlan: 'PRO_PLUS', subStatus: 'active' }).service.createOrder({ plan: 'PRO', months: 1 }, user())).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup({ active: 150 }).service.createOrder({ plan: 'PRO', months: 1 }, user())).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('verify and apply', () => {
  it('refuses a bad signature', async () => {
    const { service, rows } = setup({ rows: [row()] });
    await expect(service.verify({ orderId: 'order_A', paymentId: 'pay_1', signature: sign('order_A|pay_2') }, user())).rejects.toBeInstanceOf(BadRequestException);
    expect(rows[0].status).toBe('CREATED');
  });

  it("answers 404 for another company's order, even with a valid signature", async () => {
    const { service, rows } = setup({ rows: [row({ orgId: 'org2' })] });
    await expect(service.verify({ orderId: 'order_A', paymentId: 'pay_1', signature: sign('order_A|pay_1') }, user())).rejects.toBeInstanceOf(NotFoundException);
    expect(rows[0].status).toBe('CREATED');
  });

  it('marks paid, sets the plan and period, ends the trial and tells every server, once', async () => {
    const { apply, prisma, rows, org, plans, events } = setup({ orgPlan: 'PRO_MAX', subStatus: 'trialing', rows: [row()] });
    expect(await apply.markPaid('order_A', 'pay_1', 'checkout', 'org1', NOW)).toEqual({ applied: true, orgId: 'org1' });
    expect(rows[0]).toMatchObject({ status: 'PAID', razorpayPaymentId: 'pay_1', periodEnd: addMonths(NOW, 1) });
    expect(org.plan).toBe('PRO');
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { plan: 'PRO', status: 'active', currentPeriodEnd: addMonths(NOW, 1) } }));
    expect(plans.invalidate).toHaveBeenCalledWith('org1');
    expect(events.emitToOrg).toHaveBeenCalledWith('org1', 'session:changed', {});

    expect(await apply.markPaid('order_A', 'pay_1', 'webhook', undefined, NOW)).toEqual({ applied: false, orgId: 'org1' });
    expect(prisma.billingPayment.update).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(plans.invalidate).toHaveBeenCalledTimes(1);
  });

  it('issues one invoice in the same transaction, and none on a repeat', async () => {
    const { apply, prisma, invoices } = setup({ rows: [row({ months: 3, amount: 749_700 })] });
    await apply.markPaid('order_A', 'pay_1', 'checkout', 'org1', NOW);
    expect(invoices).toEqual([expect.objectContaining({ paymentId: 'bp1', orgId: 'org1', fy: 2026, seq: 1, number: 'MJ/26-27/00001', issuedAt: NOW, total: 749_700 })]);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    await apply.markPaid('order_A', 'pay_1', 'webhook', undefined, NOW);
    expect(invoices).toHaveLength(1);
  });

  it('lists the invoice with each payment, null until paid', async () => {
    const { service, prisma } = setup();
    prisma.billingPayment.findMany.mockResolvedValue([
      { id: 'bp1', amount: 249_900, status: 'PAID', invoice: { id: 'inv1', number: 'MJ/26-27/00001' } },
      { id: 'bp2', amount: 249_900, status: 'CREATED', invoice: null },
    ]);
    const { payments } = await service.status(user());
    expect(payments[0]).toMatchObject({ id: 'bp1', invoiceId: 'inv1', invoiceNumber: 'MJ/26-27/00001', taxable: 211_780, gst: 38_120 });
    expect(payments[1]).toMatchObject({ invoiceId: null, invoiceNumber: null });
    expect(payments[0]).not.toHaveProperty('invoice');
  });

  it('extends a renewal from the end already paid for', async () => {
    const end = new Date('2027-01-20T00:00:00Z');
    const { apply, prisma, rows } = setup({ orgPlan: 'PRO', subStatus: 'active', rows: [row()] });
    prisma.billingPayment.findFirst.mockResolvedValue({ plan: 'PRO', periodEnd: end });
    await apply.markPaid('order_A', 'pay_1', 'checkout', 'org1', NOW);
    expect(rows[0].periodEnd).toEqual(addMonths(end, 1));
  });
});

describe('webhook', () => {
  const event = (name: string, entity: Record<string, unknown>) => Buffer.from(JSON.stringify({ event: name, payload: { payment: { entity } } }));
  const captured = event('payment.captured', { id: 'pay_1', order_id: 'order_A', amount: 249_900, currency: 'INR' });

  it('refuses a bad signature and needs its secret', async () => {
    const { service } = setup({ rows: [row()] });
    await expect(service.webhook(captured, sign(captured, 'wrong'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.webhook(undefined, sign(captured, HOOK_SECRET))).rejects.toBeInstanceOf(BadRequestException);
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    await expect(service.webhook(captured, sign(captured, HOOK_SECRET))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('applies a capture once, and acknowledges repeats', async () => {
    const { service, rows, org } = setup({ rows: [row()] });
    expect(await service.webhook(captured, sign(captured, HOOK_SECRET))).toEqual({ ok: true, handled: 'paid' });
    expect(rows[0].status).toBe('PAID');
    expect(org.plan).toBe('PRO');
    expect(await service.webhook(captured, sign(captured, HOOK_SECRET))).toEqual({ ok: true, handled: 'already-paid' });
  });

  it('ignores unknown orders and a wrong amount', async () => {
    const { service, rows } = setup({ rows: [row()] });
    const other = event('payment.captured', { id: 'pay_9', order_id: 'order_Z', amount: 100, currency: 'INR' });
    expect(await service.webhook(other, sign(other, HOOK_SECRET))).toEqual({ ok: true, handled: 'ignored' });
    const cheap = event('payment.captured', { id: 'pay_1', order_id: 'order_A', amount: 100, currency: 'INR' });
    expect(await service.webhook(cheap, sign(cheap, HOOK_SECRET))).toEqual({ ok: true, handled: 'mismatch' });
    expect(rows[0].status).toBe('CREATED');
  });

  it('records a failure only while the order is unpaid', async () => {
    const failed = event('payment.failed', { id: 'pay_2', order_id: 'order_A', error_description: 'Card declined' });
    const open = setup({ rows: [row()] });
    expect(await open.service.webhook(failed, sign(failed, HOOK_SECRET))).toEqual({ ok: true, handled: 'failed' });
    expect(open.rows[0]).toMatchObject({ status: 'FAILED', failureReason: 'Card declined' });
    const paid = setup({ rows: [row({ status: 'PAID' })] });
    expect(await paid.service.webhook(failed, sign(failed, HOOK_SECRET))).toEqual({ ok: true, handled: 'ignored' });
    expect(paid.rows[0].status).toBe('PAID');
  });
});
