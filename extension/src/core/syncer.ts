import {
  CONTRACT_VERSION,
  type Batch,
  type Device,
  type IngestResponse,
  type Item,
  type TodaySummary,
} from "../../../supabase/functions/_shared/contract";
import { backoffDelay } from "./backoff";
import type { DiskQueue } from "./diskQueue";

export type SyncStatus =
  "idle" | "syncing" | "synced" | "offline" | "auth_error" | "no_token" | "error";

export interface SyncState {
  status: SyncStatus;
  queued: number;
  lastSuccessAt?: number;
  nextRetryAt?: number;
  today?: TodaySummary;
  message?: string;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface SyncerDeps {
  queue: DiskQueue;
  getToken: () => Promise<string | undefined>;
  getApiUrl: () => string;
  getDevice: () => Device;
  fetchFn: typeof fetch;
  log: Logger;
  onState: (state: SyncState) => void;
  /** Called when the size cap forced old items out, so a `queue_dropped` event can be recorded. */
  onDropped?: (count: number) => void;
  now?: () => number;
  random?: () => number;
}

type SendResult =
  | { kind: "ok" }
  | { kind: "drop"; message: string }
  | { kind: "too_large" }
  | { kind: "auth" }
  | { kind: "retry"; offline: boolean; retryAfterMs?: number; message: string };

/** How often to ping the server for fresh totals when there is nothing to upload. */
const SUMMARY_REFRESH_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Drains the disk queue to the ingest endpoint.
 *
 * Delivery guarantees: a file is deleted only after every chunk in it got a
 * 200; on failure the unsent remainder is written back. Items are
 * idempotent server-side, so at-least-once delivery yields exactly-once storage.
 */
export class Syncer {
  private running: Promise<void> | undefined;
  private attempt = 0;
  private blockedUntil = 0;
  private failedToken: string | undefined;
  private state: SyncState = { status: "idle", queued: 0 };
  private chunkSize: number;

  constructor(
    private readonly deps: SyncerDeps,
    chunkSize = 200,
  ) {
    this.chunkSize = chunkSize;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  get current(): SyncState {
    return this.state;
  }

  private setState(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onState(this.state);
  }

  /** Forget a rejected token (e.g. after the user pasted a new one) and allow an immediate retry. */
  resetAuth(): void {
    this.failedToken = undefined;
    this.blockedUntil = 0;
    this.attempt = 0;
  }

  /**
   * Runs one sync pass. A normal call joins a pass already in progress; a
   * forced call (Sync Now, shutdown) waits for it and then runs a fresh pass,
   * so items queued after the in-flight pass claimed its files are included.
   */
  flush(force = false): Promise<void> {
    if (this.running) return force ? this.running.then(() => this.flush(true)) : this.running;
    if (!force && this.now() < this.blockedUntil) return Promise.resolve();
    this.running = this.pass()
      .catch((e) => {
        this.deps.log.error(
          `sync pass failed: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`,
        );
        this.setState({ status: "error", message: String(e) });
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private async pass(): Promise<void> {
    const { queue } = this.deps;
    const dropped = await queue.enforceCap();
    if (dropped > 0) {
      this.deps.log.warn(`queue size cap reached: dropped ${dropped} oldest items`);
      this.deps.onDropped?.(dropped);
    }
    const files = await queue.claim();

    const token = await this.deps.getToken();
    if (!token) {
      this.setState({ status: "no_token", queued: await queue.count() });
      return;
    }
    if (token === this.failedToken) {
      this.setState({ status: "auth_error", queued: await queue.count() });
      return;
    }

    if (files.length === 0) {
      const last = this.state.lastSuccessAt ?? 0;
      if (this.now() - last >= SUMMARY_REFRESH_MS) {
        // Nothing to upload: an empty batch refreshes today's totals (other devices, midnight).
        const res = await this.send(token, []);
        if (res.kind === "ok") this.markSuccess(0);
        else await this.handleFailure(res, token);
      }
      return;
    }

    this.setState({ status: "syncing" });
    for (const file of files) {
      let remaining = await queue.read(file);
      while (remaining.length > 0) {
        const chunk = remaining.slice(0, this.chunkSize);
        const res = await this.send(token, chunk);
        if (res.kind === "ok") {
          remaining = remaining.slice(chunk.length);
          continue;
        }
        if (res.kind === "drop") {
          this.deps.log.error(
            `server rejected a batch of ${chunk.length} items, dropping it: ${res.message}`,
          );
          remaining = remaining.slice(chunk.length);
          continue;
        }
        if (res.kind === "too_large" && chunk.length > 1) {
          this.chunkSize = Math.max(1, Math.ceil(chunk.length / 2));
          continue;
        }
        if (res.kind === "too_large") {
          this.deps.log.error("a single item exceeds the payload limit, dropping it");
          remaining = remaining.slice(1);
          continue;
        }
        await queue.rewrite(file, remaining);
        await this.handleFailure(res, token);
        return;
      }
      await queue.remove(file);
    }
    this.markSuccess(await queue.count());
  }

  private markSuccess(queued: number): void {
    this.attempt = 0;
    this.blockedUntil = 0;
    this.setState({
      status: "synced",
      queued,
      lastSuccessAt: this.now(),
      nextRetryAt: undefined,
      message: undefined,
    });
  }

  private async handleFailure(res: SendResult, token: string): Promise<void> {
    const queued = await this.deps.queue.count();
    if (res.kind === "auth") {
      this.failedToken = token;
      this.deps.log.warn(
        `the API token was rejected by ${this.deps.getApiUrl()}; set a new token to resume syncing`,
      );
      this.setState({ status: "auth_error", queued, message: "The API token was rejected." });
      return;
    }
    const retry = res.kind === "retry" ? res : undefined;
    this.attempt++;
    const delay =
      retry?.retryAfterMs ?? backoffDelay(this.attempt, 1_000, 300_000, this.deps.random);
    this.blockedUntil = this.now() + delay;
    this.setState({
      status: retry?.offline ? "offline" : "error",
      queued,
      nextRetryAt: this.blockedUntil,
      message: retry?.message ?? res.kind,
    });
    this.deps.log.warn(
      `sync failed (${retry?.message ?? res.kind}); retrying in ${Math.round(delay / 1000)}s`,
    );
  }

  private async send(token: string, items: unknown[]): Promise<SendResult> {
    const batch: Batch = {
      version: CONTRACT_VERSION,
      sent_at: new Date(this.now()).toISOString(),
      device: this.deps.getDevice(),
      items: items as Item[],
    };
    let res: Response;
    try {
      res = await this.deps.fetchFn(this.deps.getApiUrl(), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      return { kind: "retry", offline: true, message: e instanceof Error ? e.message : String(e) };
    }

    if (res.ok) {
      try {
        const body = (await res.json()) as IngestResponse;
        if (body.today) this.setState({ today: body.today });
        if (body.rejected?.length) {
          const sample = body.rejected
            .slice(0, 3)
            .map((r) => r.reason)
            .join(" | ");
          this.deps.log.warn(`${body.rejected.length} item(s) rejected by the server: ${sample}`);
        }
        if (body.clock_shift_ms) {
          this.deps.log.info(
            `server corrected this machine's clock skew by ${body.clock_shift_ms} ms`,
          );
        }
      } catch {
        /* a 200 with an unexpected body still means the batch was stored */
      }
      return { kind: "ok" };
    }
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) return { kind: "auth" };
    if (res.status === 413) return { kind: "too_large" };
    if (res.status === 400 || res.status === 422)
      return { kind: "drop", message: detail.slice(0, 300) };
    const retryAfter = Number(res.headers.get("retry-after"));
    return {
      kind: "retry",
      offline: false,
      retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
      message: `HTTP ${res.status}`,
    };
  }
}
