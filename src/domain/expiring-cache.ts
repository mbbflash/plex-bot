/** Bounded process-local cache. Reads remove expired entries; writes sweep before eviction. */
export class ExpiringCache<Value> {
  private readonly entries = new Map<string, { value: Value; expiresAt: number }>();
  constructor(
    private readonly capacity: number,
    private readonly now = Date.now
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new Error('Cache capacity must be positive');
    }
  }

  get(key: string): Value | undefined {
    const item = this.entries.get(key);
    if (!item) {
      return undefined;
    }
    this.entries.delete(key);
    if (item.expiresAt <= this.now()) {
      return undefined;
    }
    this.entries.set(key, item);
    return item.value;
  }

  set(key: string, value: Value, ttlMs: number): void {
    const now = this.now();
    for (const [candidate, item] of this.entries) {
      if (candidate === key || item.expiresAt <= now) {
        this.entries.delete(candidate);
      }
    }
    if (this.entries.size >= this.capacity) {
      this.entries.delete(this.entries.keys().next().value!);
    }
    this.entries.set(key, { value, expiresAt: now + ttlMs });
  }
}
