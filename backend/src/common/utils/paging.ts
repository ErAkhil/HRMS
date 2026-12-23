export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export const PAGE_SIZE = 25;

/**
 * Prisma arguments for one page of a list. The query's orderBy must end with a unique column such as `id`,
 * or rows with equal sort values can repeat or go missing between pages.
 */
export function paging({ page = 1, pageSize = PAGE_SIZE }: { page?: number; pageSize?: number }) {
  return { page, pageSize, window: { skip: (page - 1) * pageSize, take: pageSize } };
}
