import { createHmac } from 'node:crypto';
import {
  MONTHLY_PRICE_PAISE, addMonths, amountFor, checkoutSignatureValid, periodEndAfter, planAfterPayment, purchaseRefusal,
  parseWebhook, webhookSignatureValid, BILLING_MONTHS, GST_PERCENT, PAID_PLANS, gstSplit,
} from './billing.logic';

const SECRET = 'test_secret';
const sign = (data: string | Buffer, secret = SECRET) => createHmac('sha256', secret).update(data).digest('hex');
const NOW = new Date('2026-12-29T10:00:00Z');

describe('prices', () => {
  it('match the upgrade page in paise', () => {
    expect(MONTHLY_PRICE_PAISE).toEqual({ PRO: 249_900, PRO_PLUS: 499_900, PRO_MAX: 899_900 });
  });

  it('multiply by the months bought', () => {
    expect(amountFor('PRO', 1)).toBe(249_900);
    expect(amountFor('PRO_PLUS', 3)).toBe(1_499_700);
    expect(amountFor('PRO_MAX', 12)).toBe(10_798_800);
  });
});

describe('checkoutSignatureValid', () => {
  it('accepts the HMAC of order|payment', () => {
    expect(checkoutSignatureValid('order_1', 'pay_1', sign('order_1|pay_1'), SECRET)).toBe(true);
  });

  it('refuses another order, another secret, the wrong length and an empty secret', () => {
    expect(checkoutSignatureValid('order_2', 'pay_1', sign('order_1|pay_1'), SECRET)).toBe(false);
    expect(checkoutSignatureValid('order_1', 'pay_1', sign('order_1|pay_1', 'other'), SECRET)).toBe(false);
    expect(checkoutSignatureValid('order_1', 'pay_1', sign('order_1|pay_1').slice(0, 10), SECRET)).toBe(false);
    expect(checkoutSignatureValid('order_1', 'pay_1', '', SECRET)).toBe(false);
    expect(checkoutSignatureValid('order_1', 'pay_1', sign('order_1|pay_1', ''), '')).toBe(false);
  });
});

describe('webhookSignatureValid', () => {
  const body = Buffer.from('{"event":"payment.captured"}');

  it('accepts the HMAC of the exact bytes', () => {
    expect(webhookSignatureValid(body, sign(body), SECRET)).toBe(true);
  });

  it('refuses a re-serialised body, a bad or short signature and an empty body', () => {
    expect(webhookSignatureValid(Buffer.from('{ "event": "payment.captured" }'), sign(body), SECRET)).toBe(false);
    expect(webhookSignatureValid(body, sign(body, 'other'), SECRET)).toBe(false);
    expect(webhookSignatureValid(body, `${sign(body)}00`, SECRET)).toBe(false);
    expect(webhookSignatureValid(Buffer.alloc(0), sign(''), SECRET)).toBe(false);
  });
});

describe('periods', () => {
  it('adds months and keeps the day inside short months', () => {
    expect(addMonths(new Date('2026-01-31T00:00:00Z'), 1).toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect(addMonths(new Date('2026-12-29T10:00:00Z'), 12).toISOString()).toBe('2027-12-29T10:00:00.000Z');
  });

  it('extends a renewal from the paid end, and starts upgrades and lapsed plans today', () => {
    const end = new Date('2027-01-15T00:00:00Z');
    expect(periodEndAfter(NOW, 'PRO', 1, { plan: 'PRO', end })).toEqual(addMonths(end, 1));
    expect(periodEndAfter(NOW, 'PRO', 1, { plan: 'PRO_MAX', end })).toEqual(addMonths(end, 1));
    expect(periodEndAfter(NOW, 'PRO_MAX', 1, { plan: 'PRO', end })).toEqual(addMonths(NOW, 1));
    expect(periodEndAfter(NOW, 'PRO', 3, { plan: 'PRO', end: new Date('2026-12-01T00:00:00Z') })).toEqual(addMonths(NOW, 3));
    expect(periodEndAfter(NOW, 'PRO', 1, null)).toEqual(addMonths(NOW, 1));
  });
});

describe('plans', () => {
  it('ends a trial on the plan paid for, and never lowers a plan an admin set higher', () => {
    expect(planAfterPayment('PRO_MAX', 'PRO', true)).toBe('PRO');
    expect(planAfterPayment('BASIC', 'PRO_PLUS', false)).toBe('PRO_PLUS');
    expect(planAfterPayment('PRO_MAX', 'PRO', false)).toBe('PRO_MAX');
  });

  it('refuses downgrades outside a trial and plans too small for the company', () => {
    expect(purchaseRefusal('PRO', 'PRO_PLUS', false, 5)).toMatch(/lower plan/);
    expect(purchaseRefusal('PRO', 'PRO_MAX', true, 5)).toBeNull();
    expect(purchaseRefusal('PRO', 'PRO', false, 5)).toBeNull();
    expect(purchaseRefusal('PRO', 'BASIC', false, 101)).toMatch(/includes 100 employees/);
    expect(purchaseRefusal('PRO_MAX', 'BASIC', false, 5000)).toBeNull();
  });
});

describe('parseWebhook', () => {
  it('reads the payment fields and refuses a body that is not JSON', () => {
    const body = Buffer.from(JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 100, currency: 'INR' } } } }));
    expect(parseWebhook(body)).toEqual({ event: 'payment.failed', orderId: 'order_1', paymentId: 'pay_1', amount: 100, currency: 'INR', reason: 'Payment failed' });
    expect(parseWebhook(Buffer.from('not json'))).toBeNull();
    expect(parseWebhook(Buffer.from('null'))).toMatchObject({ event: '', orderId: '' });
  });
});

describe('GST included in the price', () => {
  it('splits each price so taxable value plus GST is exactly what is charged', () => {
    for (const plan of PAID_PLANS) {
      for (const months of BILLING_MONTHS) {
        const amount = amountFor(plan, months);
        const { taxable, gst } = gstSplit(amount);
        expect(taxable + gst).toBe(amount);
        expect(Math.abs(gst - taxable * (GST_PERCENT / 100))).toBeLessThanOrEqual(1);
      }
    }
  });

  it('works out the Pro month by hand: 2,499 = 2,117.80 + 381.20', () => {
    expect(gstSplit(249_900)).toEqual({ taxable: 211_780, gst: 38_120 });
  });
});
