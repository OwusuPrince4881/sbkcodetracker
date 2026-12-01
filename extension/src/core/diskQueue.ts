import { promises as fs } from "node:fs";
import * as path from "node:path";

/**
 * Durable, crash-safe outbox shared by every editor window on the machine.
 *
 * - Each window appends JSON lines to its own `queue-<session>.jsonl`, so two
 *   extension hosts never write to the same file.
 * - A flush first *claims* files by atomically renaming them to
 *   `sending-<session>-<seq>.jsonl`; only the owner of a sending file uploads it.
 * - Files left behind by windows that are gone (no fresh `alive-<session>`
 *   marker) are claimed by whichever window flushes next.
 * - Torn lines from a crash are skipped; the server de-duplicates by item id,
 *   so re-sending a partially uploaded file is harmless.
 */
export interface QueueOptions {
  /** Total size cap across all queue files; the oldest files are dropped beyond it. */
  maxBytes: number;
  /** A session whose alive marker is older than this is considered gone. */
  deadAfterMs: number;
  /** Files of other sessions are only taken over once untouched for this long. */
  orphanGraceMs: number;
}

const DEFAULTS: QueueOptions = {
  maxBytes: 20 * 1024 * 1024,
  deadAfterMs: 3 * 60_000,
  orphanGraceMs: 30_000,
};

export class DiskQueue {
  private chain: Promise<unknown> = Promise.resolve();
  private seq = 0;
  private readonly opts: QueueOptions;

  constructor(
    private readonly dir: string,
    private readonly sessionId: string,
    opts: Partial<QueueOptions> = {},
    private readonly now: () => number = Date.now,
  ) {
    this.opts = { ...DEFAULTS, ...opts };
    // Session ids may contain characters that are awkward in file names.
    this.sessionId = sessionId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "session";
  }

  get activeFile(): string {
    return path.join(this.dir, `queue-${this.sessionId}.jsonl`);
  }

  private get aliveFile(): string {
    return path.join(this.dir, `alive-${this.sessionId}`);
  }

  /** Serializes file operations of this window so appends never interleave with a claim. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    await this.touchAlive();
  }

  async touchAlive(): Promise<void> {
    const t = new Date(this.now());
    await fs.writeFile(this.aliveFile, "").catch(() => undefined);
    await fs.utimes(this.aliveFile, t, t).catch(() => undefined);
  }

  /** Removes this window's liveness marker so other windows can adopt its files immediately. */
  async retire(): Promise<void> {
    await fs.rm(this.aliveFile, { force: true }).catch(() => undefined);
  }

  append(items: readonly unknown[]): Promise<void> {
    if (items.length === 0) return Promise.resolve();
    const data = items.map((i) => JSON.stringify(i)).join("\n") + "\n";
    return this.serial(() => fs.appendFile(this.activeFile, data, "utf8"));
  }

  private nextSendingName(): string {
    const stamp = this.now().toString().padStart(15, "0");
    const seq = (this.seq++).toString().padStart(6, "0");
    return path.join(this.dir, `sending-${this.sessionId}-${stamp}-${seq}.jsonl`);
  }

  private async adopt(from: string): Promise<void> {
    const to = this.nextSendingName();
    try {
      await fs.rename(from, to); // atomic: if another window won the race, this throws ENOENT
      const t = new Date(this.now());
      await fs.utimes(to, t, t).catch(() => undefined);
    } catch {
      /* already claimed elsewhere or gone */
    }
  }

  private async sessionIsDead(session: string): Promise<boolean> {
    const st = await fs.stat(path.join(this.dir, `alive-${session}`)).catch(() => undefined);
    return !st || this.now() - st.mtimeMs > this.opts.deadAfterMs;
  }

  /**
   * Claims this window's pending items plus any files abandoned by dead
   * windows. Returns the sending files owned by this window, oldest first.
   */
  claim(): Promise<string[]> {
    return this.serial(async () => {
      await this.touchAlive();
      const active = await fs.stat(this.activeFile).catch(() => undefined);
      if (active && active.size > 0) await this.adopt(this.activeFile);

      const names = await fs.readdir(this.dir).catch(() => [] as string[]);
      for (const name of names) {
        const m = /^(?:queue-(.+)|sending-(.+?)-\d{15}-\d{6})\.jsonl$/.exec(name);
        const owner = m?.[1] ?? m?.[2];
        if (!owner || owner === this.sessionId) continue;
        const full = path.join(this.dir, name);
        const st = await fs.stat(full).catch(() => undefined);
        if (!st || this.now() - st.mtimeMs < this.opts.orphanGraceMs) continue;
        if (await this.sessionIsDead(owner)) await this.adopt(full);
      }
      await this.pruneDeadMarkers(names);

      const after = await fs.readdir(this.dir).catch(() => [] as string[]);
      return after
        .filter((n) => n.startsWith(`sending-${this.sessionId}-`) && n.endsWith(".jsonl"))
        .sort()
        .map((n) => path.join(this.dir, n));
    });
  }

  private async pruneDeadMarkers(names: string[]): Promise<void> {
    for (const name of names) {
      if (!name.startsWith("alive-") || name === `alive-${this.sessionId}`) continue;
      const full = path.join(this.dir, name);
      const st = await fs.stat(full).catch(() => undefined);
      if (st && this.now() - st.mtimeMs > 24 * 60 * 60_000) await fs.rm(full, { force: true });
    }
  }

  async read(file: string): Promise<unknown[]> {
    const raw = await fs.readFile(file, "utf8").catch(() => "");
    const items: unknown[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        items.push(JSON.parse(line));
      } catch {
        /* torn write from a crash — skip the fragment */
      }
    }
    return items;
  }

  /** Atomically replaces a sending file with the items that are still unsent. */
  async rewrite(file: string, items: readonly unknown[]): Promise<void> {
    if (items.length === 0) return this.remove(file);
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, items.map((i) => JSON.stringify(i)).join("\n") + "\n", "utf8");
    await fs.rename(tmp, file);
  }

  async remove(file: string): Promise<void> {
    await fs.rm(file, { force: true });
  }

  /** Counts queued items across all queue files (any window). */
  async count(): Promise<number> {
    const names = await fs.readdir(this.dir).catch(() => [] as string[]);
    let n = 0;
    for (const name of names) {
      if (!name.endsWith(".jsonl")) continue;
      const raw = await fs.readFile(path.join(this.dir, name), "utf8").catch(() => "");
      for (let i = 0; i < raw.length; i++) if (raw.charCodeAt(i) === 10) n++;
    }
    return n;
  }

  /**
   * Keeps the queue under `maxBytes` by deleting the oldest files (never the
   * active file being appended to). Returns how many items were dropped.
   */
  enforceCap(): Promise<number> {
    return this.serial(async () => {
      const names = (await fs.readdir(this.dir).catch(() => [] as string[])).filter((n) =>
        n.endsWith(".jsonl"),
      );
      const files: { full: string; size: number; mtime: number }[] = [];
      for (const name of names) {
        const full = path.join(this.dir, name);
        const st = await fs.stat(full).catch(() => undefined);
        if (st) files.push({ full, size: st.size, mtime: st.mtimeMs });
      }
      files.sort((a, b) => a.mtime - b.mtime);
      let total = files.reduce((s, f) => s + f.size, 0);
      let dropped = 0;
      for (const f of files) {
        if (total <= this.opts.maxBytes) break;
        if (f.full === this.activeFile) continue;
        dropped += (await this.read(f.full)).length;
        await this.remove(f.full);
        total -= f.size;
      }
      return dropped;
    });
  }
}
