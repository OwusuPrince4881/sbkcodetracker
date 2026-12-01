/**
 * Decides when activity becomes a heartbeat: when the file or category
 * changes, at most every `intervalMs` while working on the same file, or on
 * save (rate limited).
 */
export class HeartbeatGate {
  private last: { entity: string; category: string; at: number } | undefined;

  constructor(
    private readonly intervalMs = 120_000,
    private readonly saveMinGapMs = 30_000,
  ) {}

  shouldSend(
    entity: string,
    category: string,
    now: number,
    opts: { isSave?: boolean } = {},
  ): boolean {
    const l = this.last;
    if (!l) return true;
    if (now < l.at) return true; // wall clock moved backwards
    if (l.entity !== entity || l.category !== category) return true;
    if (now - l.at >= this.intervalMs) return true;
    return Boolean(opts.isSave) && now - l.at >= this.saveMinGapMs;
  }

  markSent(entity: string, category: string, now: number): void {
    this.last = { entity, category, at: now };
  }

  get lastEntity(): string | undefined {
    return this.last?.entity;
  }

  get lastSentAt(): number {
    return this.last?.at ?? 0;
  }
}
