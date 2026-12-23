export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

/** A page number from the URL; anything unusable is page 1. */
export function pageParam(value: string | string[] | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? Math.min(page, 100_000) : 1;
}

export const lastPageOf = ({ total, pageSize }: { total: number; pageSize: number }) => Math.max(1, Math.ceil(total / pageSize));
