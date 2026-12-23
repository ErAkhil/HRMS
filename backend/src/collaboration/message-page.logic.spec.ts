import { olderThan, type MessageCursor } from './message-page.logic';

const at = (ms: number, id: string): MessageCursor => ({ id, createdAt: new Date(ms) });
const newestFirst = (a: MessageCursor, b: MessageCursor) =>
  b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1);

function matches(row: MessageCursor, cursor: MessageCursor) {
  const [earlier, sameTime] = olderThan(cursor).OR;
  const time = row.createdAt.getTime();
  return time < (earlier.createdAt as { lt: Date }).lt.getTime()
    || (time === (sameTime.createdAt as Date).getTime() && row.id < (sameTime as { id: { lt: string } }).id.lt);
}

describe('olderThan', () => {
  it('walks messages with equal timestamps without skipping or repeating any', () => {
    const rows = [at(1, 'a'), at(2, 'd'), at(2, 'b'), at(2, 'c'), at(2, 'e'), at(3, 'a2'), at(4, 'f')];
    const seen: string[] = [];
    let page = [...rows].sort(newestFirst).slice(0, 2);
    while (page.length > 0) {
      seen.push(...page.map((r) => r.id));
      const cursor = page[page.length - 1];
      page = rows.filter((r) => matches(r, cursor)).sort(newestFirst).slice(0, 2);
    }
    expect(seen).toEqual(['f', 'a2', 'e', 'd', 'c', 'b', 'a']);
  });
});
