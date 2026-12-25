import type { UserRole, Plan } from '@prisma/client';

export type JwtPayload = {
  sub: string;
  email: string;
  role: UserRole;
  orgId: string;
  orgName: string;
  plan: Plan;
  employeeId: string | null;
  // Token version: bumping users.tokenVersion invalidates every token issued before it.
  tv: number;
  /** One sign-in: kept through refreshes, so signing out can revoke every refresh token it was given. */
  sid?: string;
  /** Set by the JWT library when verified. */
  exp?: number;
};
