import type { Prisma, UserRole } from '@prisma/client';
import { firstRevision } from './salary-revisions';

export type NewAccount = {
  email: string;
  passwordHash: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone?: string | null;
  title: string;
  departmentId?: string | null;
  employmentType?: string;
  startDate: Date;
  salary: number;
  managerId?: string | null;
  /** The user id of whoever adds them, kept on the first salary history entry. */
  changedById?: string | null;
};

/**
 * The login and the employee record of one new person, written with the caller's transaction. Every way of adding
 * people (one hire, a CSV import) goes through here, so they all start the same: a password to replace on first
 * sign-in, a salary history that starts on the start date, and leave balances that LeaveBalanceService works out
 * from the start date rather than stored rows.
 */
export async function createEmployeeAccount(tx: Prisma.TransactionClient, orgId: string, account: NewAccount, employeeCode: string) {
  const user = await tx.user.create({
    data: { email: account.email, passwordHash: account.passwordHash, mustChangePassword: true, role: account.role, orgId },
  });
  return tx.employee.create({
    data: {
      userId: user.id,
      orgId,
      employeeCode,
      firstName: account.firstName,
      lastName: account.lastName,
      email: account.email,
      phone: account.phone,
      title: account.title,
      departmentId: account.departmentId,
      employmentType: account.employmentType ?? 'Full-time',
      startDate: account.startDate,
      salary: account.salary,
      managerId: account.managerId ?? null,
      salaryRevisions: firstRevision(orgId, account.salary, account.startDate, account.changedById),
    },
  });
}
