/** How far up a reporting chain is followed before giving up; real companies are far shallower. */
export const MAX_CHAIN = 50;

export type ManagerCandidate = { id: string; isActive: boolean } | null;

/**
 * Why `manager` can't be given to these employees, or null when it can. The caller looks the manager up within its
 * own company, so another company's id arrives here as null and reads as "not found".
 */
export function managerRefusal(employeeIds: readonly string[], manager: ManagerCandidate): string | null {
  if (!manager) return 'Manager not found in your organization';
  if (employeeIds.includes(manager.id)) return 'An employee cannot report to themselves';
  if (!manager.isActive) return 'The manager must be an active employee';
  return null;
}

/**
 * Whether making every one of `employeeIds` report to `managerId` would close a loop. Walks up from the manager
 * through `managerOf`; reaching one of the employees means they would end up managing themselves. A chain longer
 * than MAX_CHAIN (or an old loop in the data) is refused too, since it can't be proven safe.
 */
export async function chainRefusal(
  managerId: string,
  employeeIds: readonly string[],
  managerOf: (id: string) => Promise<string | null>,
): Promise<string | null> {
  const moving = new Set(employeeIds);
  let current: string | null = managerId;
  for (let step = 0; step < MAX_CHAIN; step++) {
    if (current === null) return null;
    if (moving.has(current)) return 'This would create a reporting loop: the manager already reports to this employee';
    current = await managerOf(current);
  }
  return current === null ? null : 'The reporting chain above this manager is too long to check';
}
