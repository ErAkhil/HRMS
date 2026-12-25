import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { EventsGateway } from '../events/events.gateway';

const logger = new Logger('AttendanceAudience');

/**
 * Who may see one person's attendance row live: the person, their manager and HR/super admins.
 * The whole company must not learn who clocked in late (manageableEmployees() decides the same reach).
 */
export async function attendanceWatchers(prisma: PrismaService, orgId: string, employeeId: string): Promise<string[]> {
  const [employee, admins] = await Promise.all([
    prisma.employee.findFirst({
      where: { id: employeeId, orgId },
      select: { userId: true, manager: { select: { userId: true, isActive: true, user: { select: { role: true, isActive: true } } } } },
    }),
    prisma.user.findMany({ where: { orgId, isActive: true, role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } }, select: { id: true } }),
  ]);
  if (!employee) return [];
  const m = employee.manager;
  const manager = m?.isActive && m.user.isActive && m.user.role === 'MANAGER' ? [m.userId] : [];
  return [...new Set([employee.userId, ...manager, ...admins.map((a) => a.id)])];
}

/** Sends attendance events to the row's watchers only. Never fails the request that triggered it. */
export function emitToWatchers(prisma: PrismaService, events: EventsGateway, orgId: string, employeeId: string, messages: [string, unknown][]) {
  void attendanceWatchers(prisma, orgId, employeeId)
    .then((ids) => {
      for (const id of ids) for (const [event, payload] of messages) events.emitToUser(id, event, payload);
    })
    .catch((err: unknown) => logger.warn(`Attendance event not sent: ${err instanceof Error ? err.message : String(err)}`));
}
