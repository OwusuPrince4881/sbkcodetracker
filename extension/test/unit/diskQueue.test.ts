import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DiskQueue } from "../../src/core/diskQueue";

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "tracker-queue-"));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const later = (ms: number) => () => Date.now() + ms;

describe("DiskQueue", () => {
  it("round-trips appended items through claim/read/remove", async () => {
    const q = new DiskQueue(dir, "win-a");
    await q.init();
    await q.append([{ id: 1 }, { id: 2 }]);
    await q.append([{ id: 3 }]);
    const files = await q.claim();
    expect(files).toHaveLength(1);
    expect(await q.read(files[0]!)).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    await q.remove(files[0]!);
    expect(await q.claim()).toEqual([]);
    expect(await q.count()).toBe(0);
  });

  it("keeps appending to a fresh file while a claimed file is being sent", async () => {
    const q = new DiskQueue(dir, "win-a");
    await q.init();
    await q.append([{ id: 1 }]);
    const [claimed] = await q.claim();
    await q.append([{ id: 2 }]);
    expect(await q.read(claimed!)).toEqual([{ id: 1 }]);
    const next = await q.claim();
    expect(next).toHaveLength(2); // the unsent claimed file + the new one
  });

  it("skips a torn last line left by a crash", async () => {
    const q = new DiskQueue(dir, "win-a");
    await q.init();
    await q.append([{ id: 1 }]);
    await fs.appendFile(q.activeFile, '{"id": 2, "trunc');
    const [file] = await q.claim();
    expect(await q.read(file!)).toEqual([{ id: 1 }]);
  });

  it("adopts files of a window that is gone, but never of a live one", async () => {
    const a = new DiskQueue(dir, "win-a");
    const live = new DiskQueue(dir, "win-live");
    await a.init();
    await live.init();
    await a.append([{ id: "from-a" }]);
    await live.append([{ id: "from-live" }]);
    await a.retire(); // window A closed

    const b = new DiskQueue(dir, "win-b", {}, later(60_000)); // 60s later, past the grace period
    await b.init();
    const files = await b.claim();
    const items = (await Promise.all(files.map((f) => b.read(f)))).flat();
    expect(items).toEqual([{ id: "from-a" }]);
    expect(await live.read(live.activeFile)).toEqual([{ id: "from-live" }]);
  });

  it("lets exactly one window win when two adopt the same orphan concurrently", async () => {
    const a = new DiskQueue(dir, "win-a");
    await a.init();
    await a.append([{ id: "orphan" }]);
    await a.retire();
    const b = new DiskQueue(dir, "win-b", {}, later(60_000));
    const c = new DiskQueue(dir, "win-c", {}, later(60_000));
    await Promise.all([b.init(), c.init()]);
    const [fb, fc] = await Promise.all([b.claim(), c.claim()]);
    const all = [
      ...(await Promise.all(fb.map((f) => b.read(f)))),
      ...(await Promise.all(fc.map((f) => c.read(f)))),
    ].flat();
    expect(all).toEqual([{ id: "orphan" }]);
  });

  it("rewrites a partially sent file with only the remaining items", async () => {
    const q = new DiskQueue(dir, "win-a");
    await q.init();
    await q.append([{ id: 1 }, { id: 2 }, { id: 3 }]);
    const [file] = await q.claim();
    await q.rewrite(file!, [{ id: 3 }]);
    expect(await q.read(file!)).toEqual([{ id: 3 }]);
    await q.rewrite(file!, []);
    await expect(fs.stat(file!)).rejects.toThrow();
  });

  it("drops the oldest files beyond the size cap and reports how many items", async () => {
    const q = new DiskQueue(dir, "win-a", { maxBytes: 200 });
    await q.init();
    await q.append(Array.from({ length: 10 }, (_, i) => ({ id: i, pad: "x".repeat(20) })));
    await q.claim(); // old file (~10 items, > 200 bytes)
    await new Promise((r) => setTimeout(r, 20));
    await q.append([{ id: "new" }]);
    const dropped = await q.enforceCap();
    expect(dropped).toBe(10);
    expect(await q.count()).toBe(1);
  });
});
