import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

type AddressedRequest = { ip?: string; headers?: Record<string, unknown> };

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * The address of the person, not of the web server that makes their API calls. The web server passes it on and
 * proves itself with INTERNAL_API_KEY; without that proof anyone could claim a new address on every request.
 */
export function extractIp(req: AddressedRequest): string {
  const expected = process.env.INTERNAL_API_KEY;
  const key = req.headers?.['x-internal-key'];
  const client = req.headers?.['x-client-ip'];
  if (expected && typeof key === 'string' && typeof client === 'string' && isIP(client) && timingSafeEqual(digest(key), digest(expected))) {
    return client;
  }
  return req.ip ?? 'unknown';
}
