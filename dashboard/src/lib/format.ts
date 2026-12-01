/** 2h 14m · 45m · <1m */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s > 0 && s < 60) return "<1m";
  const minutes = Math.floor(s / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Compact axis label in hours: 0, 0.5h, 2h. */
export function formatHoursAxis(seconds: number): string {
  if (seconds === 0) return "0";
  const h = seconds / 3600;
  return `${h < 1 ? h.toFixed(1).replace(/\.0$/, "") : Math.round(h * 10) / 10}h`;
}

const numberFmt = new Intl.NumberFormat();
export const formatNumber = (n: number) => numberFmt.format(Math.round(n));

export function formatPercent(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

export function formatRelative(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const diff = Math.max(0, now - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** "Mon 24" style label for a YYYY-MM-DD day. */
export function formatDayShort(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", timeZone: "UTC" });
}

export function formatDayLong(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const CATEGORY_LABELS: Record<string, string> = {
  coding: "Coding",
  reading: "Reading",
  debugging: "Debugging",
  building: "Building & testing",
  reviewing: "Reviewing diffs",
  terminal: "Terminal",
  notebook: "Notebooks",
};
export const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? c;
export const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS);
