export type MessageCursor = { id: string; createdAt: Date };

export const NEWEST_FIRST = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

/** Rows that come after the cursor in NEWEST_FIRST order; the id decides between messages sent in the same millisecond. */
export function olderThan(cursor: MessageCursor) {
  return {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  };
}
