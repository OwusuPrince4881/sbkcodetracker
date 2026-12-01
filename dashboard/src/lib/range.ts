/** Date ranges are calendar days in the user's profile timezone (YYYY-MM-DD, inclusive). */

export type Preset = "today" | "7d" | "30d" | "90d";
export interface DateRange {
  from: string;
  to: string;
  preset: Preset | "custom";
}

export const PRESETS: { id: Preset; label: string; days: number }[] = [
  { id: "today", label: "Today", days: 1 },
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in an IANA timezone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every day from..to inclusive. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Reads ?range=7d or ?from=&to= from the URL; defaults to 7 days. */
export function rangeFromParams(params: URLSearchParams, today: string): DateRange {
  const from = params.get("from");
  const to = params.get("to");
  if (from && to && DAY_RE.test(from) && DAY_RE.test(to) && from <= to) {
    return { from, to: to > today ? today : to, preset: "custom" };
  }
  const preset = PRESETS.find((p) => p.id === params.get("range")) ?? PRESETS[1]!;
  return { from: addDays(today, -(preset.days - 1)), to: today, preset: preset.id };
}
