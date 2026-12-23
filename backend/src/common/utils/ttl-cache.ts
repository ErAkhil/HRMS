/** Remembers values for a short time and never more than `max` of them, so it can't grow with the number of users. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; until: number }>();

  constructor(private readonly ttlMs: number, private readonly max = 50_000) {}

  get(key: string): T | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.until > Date.now()) return hit.value;
    this.entries.delete(key);
    return undefined;
  }

  set(key: string, value: T) {
    this.entries.delete(key);
    // A Map keeps insertion order and every entry lives equally long, so the first one is the oldest.
    if (this.entries.size >= this.max) for (const oldest of this.entries.keys()) { this.entries.delete(oldest); break; }
    this.entries.set(key, { value, until: Date.now() + this.ttlMs });
  }

  delete(key: string) {
    this.entries.delete(key);
  }
}
