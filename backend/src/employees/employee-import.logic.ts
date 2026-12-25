import { startDateRefusal } from './employee-edit.logic';

export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_ROLES = ['EMPLOYEE', 'MANAGER', 'HR_ADMIN'] as const;
export type ImportRole = (typeof IMPORT_ROLES)[number];

/** One line of the file as the browser read it; every value is text and may be missing. */
export type ImportRow = {
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: string;
  title?: string;
  department?: string;
  managerEmail?: string;
  joinDate?: string;
  annualSalary?: string;
  phone?: string;
};

export type CleanRow = {
  /** The line number people see: the header is line 1, so the first person is line 2. */
  line: number;
  firstName: string;
  lastName: string;
  email: string;
  role: ImportRole;
  title: string;
  department: string | null;
  managerEmail: string | null;
  joinDate: string;
  salary: number;
  phone: string | null;
};

export type RowResult = { line: number; email: string; ok: boolean; errors: string[] };

export type ImportContext = {
  /** Emails of every login anywhere: logins are unique across companies. */
  takenEmails: ReadonlySet<string>;
  /** Active people of the company by email, who may be named as managers. */
  activeEmployees: ReadonlyMap<string, string>;
  /** Department names already in the company, lowercased, mapped to their id. */
  departments: ReadonlyMap<string, string>;
  isOwnerEmail: (email: string) => boolean;
  today: string;
};

export type ImportCheck = {
  results: RowResult[];
  /** Valid rows ordered so that anyone's manager from the file comes before them. */
  ordered: CleanRow[];
  /** Departments the import will create, in the spelling first used. */
  newDepartments: string[];
  summary: { rows: number; valid: number; invalid: number; newDepartments: number };
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (value: string | undefined) => (value ?? '').trim();

export function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function parseRole(raw: string): ImportRole | 'SUPER_ADMIN' | null {
  const role = raw.trim().toUpperCase().replace(/[\s-]+/g, '_') || 'EMPLOYEE';
  if (role === 'SUPER_ADMIN') return role;
  return (IMPORT_ROLES as readonly string[]).includes(role) ? (role as ImportRole) : null;
}

function parseSalary(raw: string): number | null {
  const cleaned = raw.replace(/[\s,]/g, '');
  if (!cleaned) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const salary = Number(cleaned);
  return salary < 1e10 ? salary : null;
}

function cleanRow(row: ImportRow, line: number, ctx: ImportContext, errors: string[]): CleanRow {
  const email = text(row.email).toLowerCase();
  const firstName = text(row.firstName);
  const managerEmail = text(row.managerEmail).toLowerCase() || null;
  const joinDate = text(row.joinDate) || ctx.today;
  const role = parseRole(text(row.role));
  const salary = parseSalary(text(row.annualSalary));

  if (!firstName) errors.push('First name is required');
  if (!email) errors.push('Email is required');
  else if (!EMAIL.test(email) || email.length > 254) errors.push(`"${email}" is not a valid email`);
  else if (ctx.isOwnerEmail(email)) errors.push('This email is reserved for the platform owner');
  else if (ctx.takenEmails.has(email)) errors.push('This email is already in use');
  if (role === 'SUPER_ADMIN') errors.push('Super admins cannot be imported');
  else if (role === null) errors.push('Role must be EMPLOYEE, MANAGER or HR_ADMIN');
  const dateRefusal = startDateRefusal(joinDate, ctx.today);
  if (dateRefusal) errors.push(dateRefusal.replace('Start date', 'Join date'));
  if (salary === null) errors.push('Annual salary must be a number, like 85000');
  if (managerEmail && managerEmail === email) errors.push('Someone cannot be their own manager');

  return {
    line, email, firstName, managerEmail, joinDate,
    lastName: text(row.lastName),
    role: role === null || role === 'SUPER_ADMIN' ? 'EMPLOYEE' : role,
    title: text(row.title) || 'Employee',
    department: text(row.department) || null,
    salary: salary ?? 0,
    phone: text(row.phone) || null,
  };
}

/** Lines whose chain of managers inside the file comes back to them. */
function loopLines(rows: CleanRow[], byEmail: Map<string, CleanRow>): Set<number> {
  const looped = new Set<number>();
  for (const start of rows) {
    if (start.managerEmail === start.email) continue;
    const seen = new Set<string>([start.email]);
    let next = start.managerEmail ? byEmail.get(start.managerEmail) : undefined;
    while (next) {
      if (next.email === start.email) { looped.add(start.line); break; }
      if (seen.has(next.email)) break;
      seen.add(next.email);
      next = next.managerEmail ? byEmail.get(next.managerEmail) : undefined;
    }
  }
  return looped;
}

/** Managers before their reports, so each person's manager already exists when they are created. */
function managersFirst(rows: CleanRow[], byEmail: Map<string, CleanRow>): CleanRow[] {
  const placed = new Set<string>();
  const ordered: CleanRow[] = [];
  const place = (row: CleanRow) => {
    if (placed.has(row.email)) return;
    placed.add(row.email);
    const boss = row.managerEmail ? byEmail.get(row.managerEmail) : undefined;
    if (boss) place(boss);
    ordered.push(row);
  };
  rows.forEach(place);
  return ordered;
}

/** Checks every row against the file and the company. Nothing is written; an import goes ahead only with no errors. */
export function checkImport(rows: readonly ImportRow[], ctx: ImportContext): ImportCheck {
  const errors = rows.map(() => [] as string[]);
  const clean = rows.map((row, i) => cleanRow(row, i + 2, ctx, errors[i]));

  const linesByEmail = new Map<string, number[]>();
  clean.forEach((row) => { if (row.email) linesByEmail.set(row.email, [...(linesByEmail.get(row.email) ?? []), row.line]); });
  clean.forEach((row, i) => {
    const lines = linesByEmail.get(row.email) ?? [];
    if (lines.length > 1) errors[i].push(`This email appears more than once in the file (lines ${lines.join(', ')})`);
  });

  const byEmail = new Map(clean.filter((row) => linesByEmail.get(row.email)?.length === 1).map((row) => [row.email, row]));
  clean.forEach((row, i) => {
    if (row.managerEmail && row.managerEmail !== row.email && !byEmail.has(row.managerEmail) && !ctx.activeEmployees.has(row.managerEmail)) {
      errors[i].push(`Manager ${row.managerEmail} is not in this file or an active employee of this company`);
    }
  });
  const looped = loopLines(clean, byEmail);
  clean.forEach((row, i) => { if (looped.has(row.line)) errors[i].push('The managers in this file form a loop'); });

  const newDepartments = new Map<string, string>();
  for (const row of clean) {
    const key = row.department?.toLowerCase();
    if (row.department && key && !ctx.departments.has(key) && !newDepartments.has(key)) newDepartments.set(key, row.department);
  }

  const results = clean.map((row, i) => ({ line: row.line, email: row.email, ok: errors[i].length === 0, errors: errors[i] }));
  const validRows = clean.filter((_, i) => errors[i].length === 0);
  const valid = validRows.length;
  return {
    results,
    ordered: managersFirst(validRows, new Map(validRows.map((row) => [row.email, row]))),
    newDepartments: [...newDepartments.values()],
    summary: { rows: rows.length, valid, invalid: rows.length - valid, newDepartments: newDepartments.size },
  };
}
