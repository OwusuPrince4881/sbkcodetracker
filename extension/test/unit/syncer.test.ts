import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Batch } from "../../../supabase/functions/_shared/contract";
import { DiskQueue } from "../../src/core/diskQueue";
import { Syncer, type SyncerDeps } from "../../src/core/syncer";

let dir: string;
let queue: DiskQueue;
let clock: number;
let received: Batch[];

const device = {
  machine_id: "m",
  editor: "Visual Studio Code",
  name: null,
  editor_version: "1.0.0",
  extension_version: "0.1.0",
  os: "test",
  timezone: "UTC",
};
const today = { date: "2026-11-29", timezone: "UTC", seconds: 3600, goal_seconds: 7200 };
const ok = () =>
  new Response(
    JSON.stringify({ accepted: 1, duplicates: 0, rejected: [], clock_shift_ms: 0, today }),
    { status: 200 },
  );

function makeSyncer(
  fetchImpl: (batch: Batch) => Response | Promise<Response>,
  chunkSize = 200,
  token: string | null = "vst_x",
) {
  const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const batch = JSON.parse(String(init?.body)) as Batch;
    received.push(batch);
    return fetchImpl(batch);
  });
  const deps: SyncerDeps = {
    queue,
    getToken: async () => token ?? undefined,
    getApiUrl: () => "https://example.test/ingest",
    getDevice: () => device,
    fetchFn: fetchFn as unknown as typeof fetch,
    log: { info: () => {}, warn: () => {}, error: () => {} },
    onState: () => {},
    now: () => clock,
    random: () => 0.5,
  };
  return { syncer: new Syncer(deps, chunkSize), fetchFn };
}

const ids = (batches: Batch[]) =>
  batches.flatMap((b) => b.items.map((i) => (i as { id: string }).id));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "tracker-sync-"));
  queue = new DiskQueue(dir, "win");
  await queue.init();
  clock = Date.now();
  received = [];
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("Syncer", () => {
  it("uploads queued items, clears the queue and exposes today's totals", async () => {
    await queue.append([{ id: "a" }, { id: "b" }]);
    const { syncer } = makeSyncer(() => ok());
    await syncer.flush();
    expect(ids(received)).toEqual(["a", "b"]);
    expect(received[0]!.device).toEqual(device);
    expect(await queue.count()).toBe(0);
    expect(syncer.current.status).toBe("synced");
    expect(syncer.current.today).toEqual(today);
  });

  it("keeps everything when offline, backs off, then delivers once back online", async () => {
    await queue.append([{ id: "a" }]);
    let online = false;
    const { syncer, fetchFn } = makeSyncer(() => {
      if (!online) throw new TypeError("fetch failed");
      return ok();
    });
    await syncer.flush();
    expect(syncer.current.status).toBe("offline");
    expect(await queue.count()).toBe(1);

    await syncer.flush(); // still inside the backoff window: no request
    expect(fetchFn).toHaveBeenCalledTimes(1);

    online = true;
    clock += 10 * 60_000;
    await syncer.flush();
    expect(syncer.current.status).toBe("synced");
    expect(await queue.count()).toBe(0);
  });

  it("stops retrying a rejected token until it changes", async () => {
    await queue.append([{ id: "a" }]);
    const { syncer, fetchFn } = makeSyncer(() => new Response("{}", { status: 401 }));
    await syncer.flush();
    expect(syncer.current.status).toBe("auth_error");
    await syncer.flush(true);
    expect(fetchFn).toHaveBeenCalledTimes(1); // known-bad token is not re-sent
    expect(await queue.count()).toBe(1); // nothing lost
  });

  it("drops a batch the server says is malformed instead of retrying forever", async () => {
    await queue.append([{ id: "poison" }]);
    const { syncer } = makeSyncer(() => new Response('{"error":"invalid_batch"}', { status: 400 }));
    await syncer.flush();
    expect(await queue.count()).toBe(0);
  });

  it("halves the chunk size when the payload is too large", async () => {
    await queue.append([{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }]);
    const { syncer } = makeSyncer(
      (b) => (b.items.length > 2 ? new Response("{}", { status: 413 }) : ok()),
      4,
    );
    await syncer.flush();
    expect(await queue.count()).toBe(0);
    const delivered = received.filter((b) => b.items.length <= 2);
    expect(ids(delivered)).toEqual(["1", "2", "3", "4"]);
  });

  it("on a mid-file failure keeps only the unsent remainder", async () => {
    await queue.append([{ id: "1" }, { id: "2" }, { id: "3" }]);
    let calls = 0;
    const { syncer } = makeSyncer(
      () => (++calls === 1 ? ok() : new Response("{}", { status: 503 })),
      2,
    );
    await syncer.flush();
    expect(syncer.current.status).toBe("error");
    const [file] = await queue.claim();
    expect(await queue.read(file!)).toEqual([{ id: "3" }]);
  });

  it("honours Retry-After on 429", async () => {
    await queue.append([{ id: "a" }]);
    const { syncer } = makeSyncer(
      () => new Response("{}", { status: 429, headers: { "Retry-After": "120" } }),
    );
    await syncer.flush();
    expect(syncer.current.nextRetryAt).toBe(clock + 120_000);
  });

  it("a forced flush during an in-flight pass also sends items queued after that pass started", async () => {
    await queue.append([{ id: "early" }]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const { syncer } = makeSyncer(async () => {
      if (first) {
        first = false;
        await gate; // hold the first request open
      }
      return ok();
    });
    const inFlight = syncer.flush();
    await new Promise((r) => setTimeout(r, 20));
    await queue.append([{ id: "late" }]);
    const forced = syncer.flush(true);
    release();
    await Promise.all([inFlight, forced]);
    expect(ids(received)).toEqual(["early", "late"]);
    expect(await queue.count()).toBe(0);
  });

  it("keeps items locally while no token is configured", async () => {
    await queue.append([{ id: "a" }]);
    const { syncer, fetchFn } = makeSyncer(() => ok(), 200, null);
    await syncer.flush();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(syncer.current.status).toBe("no_token");
    expect(await queue.count()).toBe(1);
  });
});
