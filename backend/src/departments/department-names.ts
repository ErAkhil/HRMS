import type { Prisma } from '@prisma/client';

/**
 * Department names are unique per company whatever their case, as the CSV import matches them. The database only
 * knows exact names, so everything that adds or renames one takes this lock first and then looks for a match.
 */
export async function lockDepartmentNames(tx: Pick<Prisma.TransactionClient, '$executeRaw'>, orgId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'departments:' + orgId}))`;
}

export function sameName(orgId: string, name: string, exceptId?: string): Prisma.DepartmentWhereInput {
  return { orgId, name: { equals: name.trim(), mode: 'insensitive' }, ...(exceptId && { id: { not: exceptId } }) };
}

/** Why a department can't be deleted yet, or null. */
export function deleteRefusal(name: string, activeEmployees: number, announcements: number): string | null {
  if (activeEmployees) {
    return `Cannot delete "${name}" — ${activeEmployees} active employee${activeEmployees === 1 ? '' : 's'} assigned. Reassign them first.`;
  }
  if (announcements) {
    return `Cannot delete "${name}" — ${announcements} announcement${announcements === 1 ? ' is' : 's are'} aimed at it. Delete them or aim them at another department first.`;
  }
  return null;
}
