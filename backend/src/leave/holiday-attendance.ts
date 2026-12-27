import type { Prisma } from '@prisma/client';
import { AUTO_ABSENCE_NOTES } from '../attendance/absence-notes';
import { settleDay, type Settled } from '../attendance/day-settlement';
import { firstSettledDay } from '../attendance/settle-window.logic';
import { toKey, type DayKey } from './leave-dates';

type Tx = Prisma.TransactionClient;
export type DaySettled = Settled & { day: DayKey };

/**
 * People whose absence on `day` HR set by hand through a status change. Today such a change also writes the
 * "Set manually" marker into the note; the audit trail also covers changes made before the marker existed.
 */
async function manuallyAbsent(tx: Tx, orgId: string, day: DayKey): Promise<string[]> {
  const changes = await tx.auditLog.findMany({
    where: { orgId, action: 'attendance.status_changed', resource: { endsWith: ` ${day}` }, details: { endsWith: '→ ABSENT' } },
    select: { resource: true },
  });
  const names = [...new Set(changes.map((c) => c.resource.slice('Attendance '.length, -(day.length + 1))))];
  if (!names.length) return [];
  const people = await tx.employee.findMany({ where: { orgId }, select: { id: true, firstName: true, lastName: true } });
  return people.filter((p) => names.includes(`${p.firstName} ${p.lastName}`)).map((p) => p.id);
}

/**
 * A new holiday is a day off, so absences the system recorded by itself no longer hold. Automatic means: ABSENT,
 * never clocked in, and either one of the automatic notes or no note at all (old automatic rows had none; a manual
 * status change always writes "Set manually"), unless the audit trail shows HR set that absence by hand. Anything
 * else (a typed note, a manual change) is kept and counted.
 */
export async function clearAutoAbsences(tx: Tx, orgId: string, date: Date): Promise<{ cleared: number; kept: number }> {
  const manual = await manuallyAbsent(tx, orgId, toKey(date));
  const unworked = { employee: { orgId }, date, status: 'ABSENT' as const, checkIn: null, checkOut: null };
  const { count: cleared } = await tx.attendanceRecord.deleteMany({
    where: { ...unworked, employeeId: { notIn: manual }, OR: [{ notes: null }, { notes: { in: AUTO_ABSENCE_NOTES } }] },
  });
  const kept = await tx.attendanceRecord.count({ where: unworked });
  return { cleared, kept };
}

/**
 * Days that stopped being a holiday after the day-end job settled them get the settlement it would have given them:
 * ABSENT with the no-show note for anyone who neither clocked in nor was on leave, ON_LEAVE for approved leave.
 * Days not settled yet are left to the job.
 */
export async function resettleFreedDays(
  tx: Tx,
  org: { orgId: string; timezone: string; workDays: number[] },
  days: DayKey[],
  now = new Date(),
): Promise<DaySettled[]> {
  const row = await tx.organization.findUnique({ where: { id: org.orgId }, select: { attendanceLastRun: true, createdAt: true } });
  if (!row?.attendanceLastRun) return [];
  const last = toKey(row.attendanceLastRun);
  const first = firstSettledDay(row.createdAt, org.timezone);
  const result: DaySettled[] = [];
  for (const day of [...new Set(days)].sort()) {
    if (day > last || day < first) continue;
    const settled = await settleDay(tx, org, day, now);
    result.push({ day, ...settled });
  }
  return result;
}

export const clearedNote = (cleared: number, date: Date) => cleared
  ? `${cleared} automatic ${cleared === 1 ? 'absence' : 'absences'} on ${toKey(date)} removed.`
  : null;

export const keptNote = (kept: number, date: Date) => kept
  ? `${kept} absence(s) on ${toKey(date)} were set by hand or carry a note, so they were kept. Remove any the holiday should excuse.`
  : null;

export function settledNote(results: DaySettled[]): string | null {
  const parts = results.map(({ day, absent, onLeave }) => {
    if (!absent && !onLeave) return `${day} was re-checked: nobody needed to be marked absent.`;
    const bits = [absent && `${absent} ${absent === 1 ? 'person' : 'people'} marked absent`, onLeave && `${onLeave} marked on leave`].filter(Boolean);
    return `${bits.join(' and ')} for ${day}.`;
  });
  return parts.length ? parts.join(' ') : null;
}
