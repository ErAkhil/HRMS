// Shared test setup for the admin specs. Named *.mock-spec.ts so jest doesn't run it and the build leaves it out.
import type { UserRole } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { SessionStateService } from '../auth/session-state.service';
import type { EventsGateway } from '../events/events.gateway';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { SeatLimitService } from '../plan/seat-limit.service';
import { seatState } from '../plan/seat-limits.logic';
import { AdminService } from './admin.service';

export type Target = {
  orgId: string;
  role: UserRole;
  email?: string;
  isActive?: boolean;
  employee?: { id: string; exitReason: string | null; endDate: Date | null; firstName?: string; lastName?: string; managerId?: string | null } | null;
};

export function setup(target: Target) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ email: 'someone@x.com', org: { name: 'Apex' }, ...target }),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn(),
    },
    employee: {
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn(),
    },
    department: { updateMany: jest.fn() },
    leaveRequest: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
    claim: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    exitChecklist: { deleteMany: jest.fn() },
    organization: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'UTC' }), findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((work: (tx: typeof prisma) => Promise<unknown>) => work(prisma));
  const audit = { log: jest.fn() };
  const sessions = { invalidate: jest.fn() };
  const seats = { assertCanAdd: jest.fn().mockResolvedValue(seatState(5, 'PRO')) };
  const service = new AdminService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    sessions as unknown as SessionStateService,
    { emitToUser: jest.fn() } as unknown as EventsGateway,
    seats as unknown as SeatLimitService,
  );
  return { service, prisma, audit, sessions, seats };
}

/** What switching an account off writes to it: the token version ends its sessions for good. */
export const OFF = { isActive: false, tokenVersion: { increment: 1 } };

export const as = (role: UserRole) => ({ sub: 'me', orgId: 'o1', role }) as JwtPayload;
