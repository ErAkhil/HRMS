import type { Prisma } from '@prisma/client';

export const formatEmployeeCode = (n: number) => `EMP-${String(n).padStart(4, '0')}`;

/** The number inside a code made by formatEmployeeCode. */
export const employeeCodeNumber = (code: string) => Number(code.slice(4));

/**
 * Next code after the highest in use. Counting rows would reissue a taken code once anyone has been deleted, and
 * codes are compared as numbers because "EMP-9999" sorts after "EMP-10000". Other formats are ignored. Two hires
 * saved at once get the same answer: the unique code per company rejects the second, so the caller must retry.
 */
export async function nextEmployeeCode(db: Pick<Prisma.TransactionClient, '$queryRaw'>, orgId: string): Promise<string> {
  const [row] = await db.$queryRaw<{ highest: number | null }[]>`
    SELECT MAX(SUBSTRING("employeeCode" FROM 5)::int) AS highest
    FROM employees
    WHERE "orgId" = ${orgId} AND "employeeCode" ~ '^EMP-[0-9]{1,9}$'`;
  return formatEmployeeCode((row?.highest ?? 0) + 1);
}

