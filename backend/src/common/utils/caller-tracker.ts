import { createHash } from 'node:crypto';
import { extractIp } from './extract-ip';

type TrackedRequest = { ip?: string; headers?: Record<string, unknown>; body?: unknown };

/** Body fields that identify who a signed-out request is about. */
const BODY_KEYS = ['email', 'refreshToken', 'token', 'idToken'] as const;

const digest = (value: string) => createHash('sha256').update(value).digest('base64url');

/**
 * Who a request counts against in the rate limiter. A whole office can share one address, so counting only by
 * address would make its people share a single allowance. The separate "ip" limit caps the total from an address,
 * because everything used here can be varied by the caller.
 */
export function trackCaller(req: TrackedRequest): string {
  const authorization = req.headers?.authorization;
  if (typeof authorization === 'string' && authorization) return `session:${digest(authorization)}`;
  if (typeof req.body === 'object' && req.body !== null) {
    const body = req.body as Record<string, unknown>;
    for (const key of BODY_KEYS) {
      const value = body[key];
      if (typeof value === 'string' && value) return `${key}:${digest(value.trim().toLowerCase())}`;
    }
  }
  return `ip:${extractIp(req)}`;
}
