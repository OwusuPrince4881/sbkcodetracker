import { describe, expect, it } from "vitest";
import { BARS, contextLines, pickLine, type PipContext } from "./pipLines";

const base = (over: Partial<PipContext> = {}): PipContext => ({
  page: "overview",
  name: "Prince",
  todaySeconds: 0,
  goalSeconds: 7200,
  streak: 0,
  now: new Date(2026, 10, 30, 15, 0), // Monday 15:00 local
  ...over,
});

describe("Pip context lines", () => {
  it("celebrates a smashed goal first", () => {
    expect(contextLines(base({ todaySeconds: 8000 }))[0]).toMatch(/^Goal smashed — 2h 13m today/);
  });
  it("counts down when past halfway", () => {
    expect(contextLines(base({ todaySeconds: 5400 }))[0]).toBe(
      "30m to go. You're cooking, Prince.",
    );
  });
  it("nudges when nothing is coded after noon", () => {
    expect(contextLines(base())[0]).toMatch(/^No code yet today/);
  });
  it("tells night owls to commit and sleep", () => {
    expect(contextLines(base({ now: new Date(2026, 10, 30, 2, 15) }))[0]).toMatch(
      /Commit, push, sleep/,
    );
  });
  it("hypes streaks, with a bigger line from a week on", () => {
    expect(contextLines(base({ streak: 3 }))).toContain("3-day streak! Don't break the chain.");
    expect(contextLines(base({ streak: 9 })).join(" ")).toMatch(/9 days straight/);
  });
  it("adds a page-specific line", () => {
    expect(contextLines(base({ page: "goals", streak: 4 }))).toContain(
      "Streak at 4. Let's make tomorrow 5.",
    );
  });
});

describe("pickLine", () => {
  it("never repeats a recent line while fresh ones remain", () => {
    const recent = BARS.slice(0, BARS.length - 1);
    expect(pickLine("bars", base(), recent).text).toBe(BARS[BARS.length - 1]);
  });
  it("falls back to hype when no context line applies", () => {
    const quiet = base({ goalSeconds: 0, now: new Date(2026, 10, 30, 11, 30), page: "other" }); // weekday late morning
    expect(pickLine("context", quiet, []).kind).toBe("hype");
  });
});
