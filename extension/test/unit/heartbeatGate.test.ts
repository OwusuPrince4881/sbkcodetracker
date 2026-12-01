import { describe, expect, it } from "vitest";
import { HeartbeatGate } from "../../src/core/heartbeatGate";

describe("HeartbeatGate", () => {
  it("sends the first heartbeat, then throttles the same file to one per interval", () => {
    const g = new HeartbeatGate(120_000, 30_000);
    expect(g.shouldSend("a.ts", "coding", 0)).toBe(true);
    g.markSent("a.ts", "coding", 0);
    expect(g.shouldSend("a.ts", "coding", 60_000)).toBe(false);
    expect(g.shouldSend("a.ts", "coding", 120_000)).toBe(true);
  });

  it("sends immediately when the file or category changes", () => {
    const g = new HeartbeatGate();
    g.markSent("a.ts", "coding", 1_000);
    expect(g.shouldSend("b.ts", "coding", 1_001)).toBe(true);
    expect(g.shouldSend("a.ts", "debugging", 1_001)).toBe(true);
  });

  it("lets saves through after a shorter gap", () => {
    const g = new HeartbeatGate(120_000, 30_000);
    g.markSent("a.ts", "coding", 0);
    expect(g.shouldSend("a.ts", "coding", 10_000, { isSave: true })).toBe(false);
    expect(g.shouldSend("a.ts", "coding", 31_000, { isSave: true })).toBe(true);
  });

  it("recovers when the wall clock jumps backwards", () => {
    const g = new HeartbeatGate();
    g.markSent("a.ts", "coding", 1_000_000);
    expect(g.shouldSend("a.ts", "coding", 500_000)).toBe(true);
  });
});
