import { describe, expect, it } from "vitest";
import { buildDaily } from "../components/charts";
import { formatDuration, formatHoursAxis, formatPercent, formatRelative } from "./format";
import { addDays, eachDay, rangeFromParams, todayIn } from "./range";

describe("format", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(30)).toBe("<1m");
    expect(formatDuration(45 * 60)).toBe("45m");
    expect(formatDuration(2 * 3600)).toBe("2h");
    expect(formatDuration(2 * 3600 + 14 * 60 + 59)).toBe("2h 14m");
  });
  it("formats axis hours and percents", () => {
    expect(formatHoursAxis(0)).toBe("0");
    expect(formatHoursAxis(1800)).toBe("0.5h");
    expect(formatHoursAxis(7200)).toBe("2h");
    expect(formatPercent(1, 3)).toBe("33%");
    expect(formatPercent(1, 0)).toBe("0%");
  });
  it("formats relative times", () => {
    const now = Date.parse("2026-11-30T12:00:00Z");
    expect(formatRelative(null, now)).toBe("never");
    expect(formatRelative("2026-11-30T11:58:00Z", now)).toBe("2 min ago");
    expect(formatRelative("2026-11-29T11:00:00Z", now)).toBe("yesterday");
  });
});

describe("range", () => {
  it("computes 'today' in the profile timezone, not the browser's", () => {
    const instant = new Date("2026-11-30T03:00:00Z");
    expect(todayIn("UTC", instant)).toBe("2026-11-30");
    expect(todayIn("America/New_York", instant)).toBe("2026-11-29");
    expect(todayIn("Asia/Tokyo", instant)).toBe("2026-11-30");
  });
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(eachDay("2026-11-28", "2026-11-30")).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });
  it("reads presets and custom ranges from the URL", () => {
    expect(rangeFromParams(new URLSearchParams(""), "2026-11-30")).toEqual({
      from: "2026-11-24",
      to: "2026-11-30",
      preset: "7d",
    });
    expect(rangeFromParams(new URLSearchParams("range=today"), "2026-11-30")).toMatchObject({
      from: "2026-11-30",
      to: "2026-11-30",
    });
    expect(
      rangeFromParams(new URLSearchParams("from=2026-11-01&to=2026-11-10"), "2026-11-30"),
    ).toEqual({
      from: "2026-11-01",
      to: "2026-11-10",
      preset: "custom",
    });
    // Invalid/backwards ranges fall back to the default.
    expect(
      rangeFromParams(new URLSearchParams("from=2026-11-10&to=2026-11-01"), "2026-11-30").preset,
    ).toBe("7d");
  });
});

describe("buildDaily", () => {
  const rows = [
    { day: "2026-11-29", key: "a", label: "A", seconds: 100 },
    { day: "2026-11-29", key: "b", label: "B", seconds: 50 },
    { day: "2026-11-30", key: "c", label: "C", seconds: 10 },
    { day: "2026-11-30", key: "d", label: "D", seconds: 5 },
  ];
  it("zero-fills every day and keeps series in rank order with fixed slots", () => {
    const { data, series } = buildDaily(rows, "2026-11-28", "2026-11-30", 5);
    expect(data.map((d) => d.day)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
    expect(series.map((s) => s.key)).toEqual(["a", "b", "c", "d"]);
    expect(series[0]!.color).toBe("var(--series-1)");
  });
  it("folds the tail into Other instead of generating new colors", () => {
    const { data, series } = buildDaily(rows, "2026-11-29", "2026-11-30", 2);
    expect(series.map((s) => s.key)).toEqual(["a", "b", "__other"]);
    expect(data.find((d) => d.day === "2026-11-30")!.__other).toBe(15);
  });
});
