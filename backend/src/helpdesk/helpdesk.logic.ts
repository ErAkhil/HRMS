import type { TicketStatus, UserRole } from '@prisma/client';

export type TicketActor = { isHr: boolean; isRaiser: boolean };

export const isHrRole = (role: UserRole) => role === 'HR_ADMIN' || role === 'SUPER_ADMIN';

const HR_MOVES: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING', 'RESOLVED', 'CLOSED'],
  WAITING: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: ['OPEN'],
};

// The raiser may give up on any live ticket, or say a "resolved" one isn't fixed.
const RAISER_MOVES: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['CLOSED'],
  IN_PROGRESS: ['CLOSED'],
  WAITING: ['CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
};

export function allowedMoves(from: TicketStatus, actor: TicketActor): TicketStatus[] {
  const moves = new Set<TicketStatus>([
    ...(actor.isHr ? HR_MOVES[from] : []),
    ...(actor.isRaiser ? RAISER_MOVES[from] : []),
  ]);
  return [...moves];
}

export const canMove = (from: TicketStatus, to: TicketStatus, actor: TicketActor) => allowedMoves(from, actor).includes(to);

/** RESOLVED stamps the time; reopening or picking it back up clears it; closing keeps it. */
export function resolvedAtAfter(to: TicketStatus, current: Date | null, now = new Date()): Date | null {
  if (to === 'RESOLVED') return now;
  if (to === 'CLOSED') return current;
  return null;
}

/** HR may always write; the raiser only while the ticket isn't closed. Internal notes are HR only. */
export function commentRefusal(status: TicketStatus, actor: TicketActor, internal: boolean): string | null {
  if (internal && !actor.isHr) return 'Only HR can add internal notes';
  if (!actor.isHr && status === 'CLOSED') return 'This ticket is closed; raise a new one if you still need help';
  return null;
}
