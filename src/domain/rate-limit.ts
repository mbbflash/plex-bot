const MAX_SENDERS = 1_000;

/** Limite in memoria: contare nel database consumerebbe proprio la quota da proteggere. */
export class RateLimit {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now = Date.now
  ) {}

  allows(sender: string): boolean {
    const now = this.now();
    const current = this.windows.get(sender);
    if (current && current.endsAt > now) {
      current.count += 1;
      return current.count <= this.max;
    }
    this.forgetOld(now);
    this.windows.set(sender, { count: 1, endsAt: now + this.windowMs });
    return true;
  }

  private forgetOld(now: number): void {
    if (this.windows.size < MAX_SENDERS) {
      return;
    }
    for (const [sender, { endsAt }] of this.windows) {
      if (endsAt <= now) {
        this.windows.delete(sender);
      }
    }
    // Sono tutti recenti: esce il più vecchio, così la memoria resta limitata.
    const [oldest] = this.windows.keys();
    if (this.windows.size >= MAX_SENDERS && oldest !== undefined) {
      this.windows.delete(oldest);
    }
  }
}
