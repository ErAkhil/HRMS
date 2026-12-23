import type { LetterKind } from '@prisma/client';

export const LETTER_PLACEHOLDERS = [
  'employee.name',
  'employee.firstName',
  'employee.code',
  'employee.title',
  'employee.department',
  'employee.startDate',
  'employee.endDate',
  'employee.endDateOrPresent',
  'employee.annualSalary',
  'manager.name',
  'company.name',
  'today',
  'issuer.name',
] as const;

export type LetterPlaceholder = (typeof LETTER_PLACEHOLDERS)[number];
export type LetterValues = Partial<Record<LetterPlaceholder, string | null | undefined>>;

const KNOWN = new Set<string>(LETTER_PLACEHOLDERS);
const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;

/** Every distinct placeholder name in a template body, in the order they first appear. */
export function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1].trim()))];
}

export function unknownPlaceholders(body: string): string[] {
  return placeholdersIn(body).filter((name) => !KNOWN.has(name));
}

/** Fills known placeholders; a missing value becomes an empty string, never "undefined" or "null". */
export function fillLetter(body: string, values: LetterValues): string {
  return body.replace(PLACEHOLDER, (whole, raw: string) => {
    const name = raw.trim();
    if (!KNOWN.has(name)) return whole;
    return values[name as LetterPlaceholder] ?? '';
  });
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "23 Dec 2026". Dates are read in UTC because start and end dates are stored as midnight UTC days. */
export function formatLetterDate(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  return DATE_FORMAT.format(date);
}

const WHOLE_INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatInr(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '';
  return (Number.isInteger(amount) ? WHOLE_INR : INR).format(amount);
}

const fullName = (p: { firstName: string; lastName: string } | null | undefined) => (p ? `${p.firstName} ${p.lastName}`.trim() : '');

export type LetterContext = {
  employee: {
    firstName: string;
    lastName: string;
    employeeCode: string;
    title: string;
    startDate: Date;
    endDate: Date | null;
    /** Annual gross. */
    salary: number;
    department: { name: string } | null;
    manager: { firstName: string; lastName: string } | null;
  };
  companyName: string;
  issuerName: string;
  today: Date;
};

export function letterValues({ employee, companyName, issuerName, today }: LetterContext): LetterValues {
  return {
    'employee.name': fullName(employee),
    'employee.firstName': employee.firstName,
    'employee.code': employee.employeeCode,
    'employee.title': employee.title,
    'employee.department': employee.department?.name,
    'employee.startDate': formatLetterDate(employee.startDate),
    'employee.endDate': formatLetterDate(employee.endDate),
    // Experience letters for people still employed read "to present" instead of ending mid-sentence.
    'employee.endDateOrPresent': formatLetterDate(employee.endDate) || 'present',
    'employee.annualSalary': formatInr(employee.salary),
    'manager.name': fullName(employee.manager),
    'company.name': companyName,
    today: formatLetterDate(today),
    'issuer.name': issuerName,
  };
}

export const STARTER_TEMPLATES: { name: string; kind: LetterKind; body: string }[] = [
  {
    name: 'Experience certificate',
    kind: 'EXPERIENCE',
    body: `TO WHOM IT MAY CONCERN

This is to certify that {{employee.name}} (Employee code: {{employee.code}}) has worked with {{company.name}} from {{employee.startDate}} to {{employee.endDateOrPresent}}.

During this period, {{employee.firstName}} held the position of {{employee.title}} in the {{employee.department}} department.

We thank {{employee.firstName}} for their contributions and wish them success in their future endeavours.

For {{company.name}}`,
  },
  {
    name: 'Relieving letter',
    kind: 'RELIEVING',
    body: `Dear {{employee.name}},

This letter confirms that your resignation from the position of {{employee.title}} has been accepted, and you are relieved from your duties at {{company.name}} with effect from the close of business on {{employee.endDate}}.

Our records show that you joined {{company.name}} on {{employee.startDate}} (Employee code: {{employee.code}}).

We appreciate your time with us and wish you all the best for the future.

Yours sincerely,`,
  },
  {
    name: 'Salary certificate',
    kind: 'SALARY_CERTIFICATE',
    body: `TO WHOM IT MAY CONCERN

This is to certify that {{employee.name}} (Employee code: {{employee.code}}) is employed with {{company.name}} as {{employee.title}} in the {{employee.department}} department since {{employee.startDate}}.

According to our records, the current annual gross salary of {{employee.firstName}} is {{employee.annualSalary}}.

This certificate is issued at the request of the employee for whatever purpose it may serve.

For {{company.name}}`,
  },
];
