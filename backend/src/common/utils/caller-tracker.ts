import { createHash } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { extractIp } from './extract-ip';

type TrackedRequest = { ip?: string; headers?: Record<string, unknown>; body?: unknown };

/** Body fields that identify who a signed-out request is about. */
const BODY_KEYS = ['email', 'refreshToken', 'token', 'idToken'] as const;

const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const verifier = new JwtService();

/**
 * The session key of a genuine access token. The throttler runs before any guard, so a header that was never checked
 * would let a caller pick a fresh allowance on every request by sending made-up tokens.
 */
function verifiedSession(authorization: unknown): string | null {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (typeof authorization !== 'string' || !secret) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!match) return null;
  try {
    const payload = verifier.verify<{ sub?: unknown }>(match[1], { secret });
    return typeof payload.sub === 'string' && payload.sub ? `session:${digest(match[1])}` : null;
  } catch {
    return null;
  }
}

function passwordAttempt(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string') return null;
  return `email:${digest(email.trim().toLowerCase())}`;
}

/**
 * Who a request counts against in the rate limiter. A whole office can share one address, so counting only by
 * address would make its people share a single allowance. The separate "ip" limit caps the total from an address,
 * because everything used here can be varied by the caller.
 */
export function trackCaller(req: TrackedRequest): string {
  // A password attempt always counts against the account it targets: a real token of the caller's own (they can sign
  // in again for a fresh one) must not buy a new allowance for guessing someone else's password.
  const attempt = passwordAttempt(req.body);
  if (attempt) return attempt;
  const session = verifiedSession(req.headers?.authorization);
  if (session) return session;
  if (typeof req.body === 'object' && req.body !== null) {
    const body = req.body as Record<string, unknown>;
    for (const key of BODY_KEYS) {
      const value = body[key];
      if (typeof value === 'string' && value) return `${key}:${digest(value.trim().toLowerCase())}`;
    }
  }
  return `ip:${extractIp(req)}`;
}
