export const TALENT_AREAS = [
  'ENGINEERING', 'DESIGN', 'PRODUCT', 'HR', 'SALES', 'CUSTOMER_SUCCESS', 'MARKETING', 'MANAGEMENT', 'OTHER',
] as const;
export type TalentArea = (typeof TALENT_AREAS)[number];

export const TALENT_STATUSES = ['NEW', 'REVIEWED', 'CONTACTED', 'ARCHIVED'] as const;
export type TalentStatus = (typeof TALENT_STATUSES)[number];

export const AREA_LABELS: Record<TalentArea, string> = {
  ENGINEERING: 'Engineering',
  DESIGN: 'Design',
  PRODUCT: 'Product',
  HR: 'HR & People',
  SALES: 'Sales',
  CUSTOMER_SUCCESS: 'Customer success',
  MARKETING: 'Marketing',
  MANAGEMENT: 'Management',
  OTHER: 'Something else',
};

export const INTRO_MIN = 50;
export const INTRO_MAX = 2000;
export const DUPLICATE_WINDOW_DAYS = 30;
export const EMAIL_DAILY_LIMIT = 3;

const DAY_MS = 86_400_000;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Blank strings become null so optional columns stay empty rather than holding "". */
export function cleanOptional(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Bots fill every field they find; people never see the hidden one. */
export function isHoneypotFilled(website: string | null | undefined) {
  return Boolean(website?.trim());
}

export function duplicateSince(now: Date) {
  return new Date(now.getTime() - DUPLICATE_WINDOW_DAYS * DAY_MS);
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || 'there';
}

export function areaLabel(area: string) {
  return (AREA_LABELS as Record<string, string>)[area] ?? area;
}

/** Audit entries outlive a deletion, so they keep only enough to recognise the person, not contact them. */
export function maskEmail(email: string) {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}***@${domain}`;
}

export function maskName(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).map((part) => `${part.slice(0, 1)}***`).join(' ') || '***';
}
