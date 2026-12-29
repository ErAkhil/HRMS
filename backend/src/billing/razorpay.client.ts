import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

const API = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 15_000;

export const PAYMENTS_OFF = 'Online payment is not set up yet. Email sales@monja.app and we will set up your plan.';

export type RazorpayOrder = { id: string; amount: number; currency: string; status: string };

/** Razorpay's REST API over fetch: the keys come from the environment and are read on each call. */
@Injectable()
export class RazorpayClient {
  private readonly logger = new Logger(RazorpayClient.name);

  get keyId(): string {
    return process.env.RAZORPAY_KEY_ID?.trim() ?? '';
  }

  get keySecret(): string {
    return process.env.RAZORPAY_KEY_SECRET?.trim() ?? '';
  }

  get webhookSecret(): string {
    return process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? '';
  }

  get enabled(): boolean {
    return !!this.keyId && !!this.keySecret;
  }

  async createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder> {
    if (!this.enabled) throw new ServiceUnavailableException(PAYMENTS_OFF);
    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(`${API}/orders`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(`Razorpay order request failed: ${err instanceof Error ? err.message : String(err)}`);
      throw new BadGatewayException('Could not reach the payment provider. Please try again.');
    }
    const body = (await res.json().catch(() => null)) as (RazorpayOrder & { error?: { description?: string } }) | null;
    if (!res.ok || !body?.id) {
      this.logger.warn(`Razorpay refused an order (${res.status}): ${body?.error?.description ?? 'no details'}`);
      throw new BadGatewayException('The payment provider could not start this payment. Please try again.');
    }
    return { id: body.id, amount: body.amount, currency: body.currency, status: body.status };
  }
}
