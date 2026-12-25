import type { UserRole } from '@prisma/client';

type Viewer = { role: UserRole; employeeId: string | null };
type Person = { id: string; managerId: string | null };

/**
 * Of the people who turned "show me in the directory" off, those this viewer must not find in the directory, search
 * or org chart. HR and super admins see everyone, and so does a person's own manager; nobody is hidden from themselves.
 */
export function hiddenFor(viewer: Viewer, optedOut: Person[]): string[] {
  if (viewer.role === 'HR_ADMIN' || viewer.role === 'SUPER_ADMIN') return [];
  return optedOut.filter((p) => p.id !== viewer.employeeId && (!viewer.employeeId || p.managerId !== viewer.employeeId)).map((p) => p.id);
}

/** The org chart without hidden people: whoever reported to one hangs under the nearest visible manager above. */
export function withoutHidden<T extends Person>(rows: T[], hidden: readonly string[]): T[] {
  if (!hidden.length) return rows;
  const gone = new Set(hidden);
  const managerOf = new Map(rows.map((r) => [r.id, r.managerId]));
  const visibleAbove = (start: string | null) => {
    let id = start;
    for (let steps = 0; id && gone.has(id) && steps <= rows.length; steps++) id = managerOf.get(id) ?? null;
    return id && !gone.has(id) ? id : null;
  };
  return rows.filter((r) => !gone.has(r.id)).map((r) => (r.managerId && gone.has(r.managerId) ? { ...r, managerId: visibleAbove(r.managerId) } : r));
}
