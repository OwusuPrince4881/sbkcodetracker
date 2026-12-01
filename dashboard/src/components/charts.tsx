import { useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  categoryLabel,
  CATEGORY_ORDER,
  formatDayLong,
  formatDayShort,
  formatDuration,
  formatHoursAxis,
  formatNumber,
} from "../lib/format";
import { eachDay } from "../lib/range";
import { Pip } from "./Pip";
import { Empty } from "./ui";

/** Categorical slots in fixed order (validated palette). Never cycled: beyond 6, fold into "Other". */
export const SERIES = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
  "var(--series-6)",
];
export const OTHER = "var(--series-other)";
const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(
  CATEGORY_ORDER.map((c, i) => [c, `var(--series-${i + 1})`]),
);
export const categoryColor = (c: string) => CATEGORY_COLORS[c] ?? OTHER;

const axisTick = { fill: "var(--text-tertiary)", fontSize: 11 };

export function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            className="inline-block size-2.5 rounded-[3px]"
            style={{ background: i.color }}
            aria-hidden
          />
          <span>{i.label}</span>
          {i.value && <span className="num text-ink-3">{i.value}</span>}
        </li>
      ))}
    </ul>
  );
}

function TooltipBox({
  title,
  rows,
  footer,
}: {
  title: string;
  rows: { label: string; color: string; value: string }[];
  footer?: string;
}) {
  return (
    <div className="min-w-44 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium text-ink">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-2">
            <span
              className="inline-block size-2 rounded-[2px]"
              style={{ background: r.color }}
              aria-hidden
            />
            {r.label}
          </span>
          <span className="num text-ink">{r.value}</span>
        </div>
      ))}
      {footer && <div className="mt-1.5 border-t border-line pt-1.5 text-ink-2">{footer}</div>}
    </div>
  );
}

// ---- Daily stacked bars ------------------------------------------------------------

export interface DailySeries {
  key: string;
  label: string;
  color: string;
}

/**
 * Builds a stacked daily dataset from (day, key, seconds) rows: the top N keys
 * by total keep their own slot, the rest fold into "Other". Every day in the
 * range is present (zero-filled) so gaps read as "no coding".
 */
export function buildDaily(
  rows: { day: string; key: string; label: string; seconds: number }[],
  from: string,
  to: string,
  maxSeries = 5,
  colorFor?: (key: string, index: number) => string,
): { data: Record<string, number | string>[]; series: DailySeries[] } {
  const totals = new Map<string, { label: string; seconds: number }>();
  for (const r of rows) {
    const t = totals.get(r.key) ?? { label: r.label, seconds: 0 };
    t.seconds += r.seconds;
    totals.set(r.key, t);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1].seconds - a[1].seconds);
  const kept = ranked.slice(0, ranked.length > maxSeries + 1 ? maxSeries : maxSeries + 1);
  const keptKeys = new Set(kept.map(([k]) => k));
  const series: DailySeries[] = kept.map(([key, v], i) => ({
    key,
    label: v.label,
    color: colorFor ? colorFor(key, i) : (SERIES[i] ?? OTHER),
  }));
  if (ranked.length > kept.length) series.push({ key: "__other", label: "Other", color: OTHER });

  const byDay = new Map<string, Record<string, number | string>>();
  for (const day of eachDay(from, to)) byDay.set(day, { day });
  for (const r of rows) {
    const d = byDay.get(r.day);
    if (!d) continue;
    const k = keptKeys.has(r.key) ? r.key : "__other";
    d[k] = (Number(d[k]) || 0) + r.seconds;
  }
  return { data: [...byDay.values()], series };
}

/** Y-axis ticks on round durations (15m, 30m, 1h, 2h…) with at most ~5 steps. */
export function durationTicks(maxSeconds: number): number[] {
  const steps = [900, 1800, 3600, 7200, 10800, 14400, 21600, 43200];
  const step = steps.find((s) => maxSeconds / s <= 5) ?? 86400;
  const top = Math.max(step, Math.ceil(maxSeconds / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/** Rounds only the top-most non-zero segment of each stack (data-end at the top, baseline square). */
function stackShape(series: DailySeries[]) {
  return function Shape(props: unknown) {
    const { x, y, width, height, fill, payload, dataKey } = props as {
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      payload: Record<string, number>;
      dataKey: string;
    };
    if (!height || height <= 0) return <g />;
    const top = [...series].reverse().find((s) => Number(payload[s.key]) > 0)?.key;
    const r = top === dataKey ? Math.min(4, width / 2, height) : 0;
    const path =
      r > 0
        ? `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`
        : `M${x},${y} h${width} v${height} h${-width} Z`;
    // The surface-colored stroke is the 2px gap between stacked segments.
    return <path d={path} fill={fill} stroke="var(--surface-1)" strokeWidth={2} />;
  };
}

export function DailyChart({
  data,
  series,
  height = 240,
}: {
  data: Record<string, number | string>[];
  series: DailySeries[];
  height?: number;
}) {
  const shape = useMemo(() => stackShape(series), [series]);
  const total = (d: Record<string, number | string>) =>
    series.reduce((s, x) => s + (Number(d[x.key]) || 0), 0);
  if (data.every((d) => total(d) === 0))
    return (
      <Empty art={<Pip state="sleeping" size={84} />}>No coding activity in this range yet.</Empty>
    );
  const many = data.length > 14;
  const ticks = durationTicks(Math.max(...data.map(total)));
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, bottom: 0, left: -8 }}
          barCategoryGap={many ? "18%" : "28%"}
        >
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis
            dataKey="day"
            tickFormatter={(d: string) =>
              data.length > 31
                ? new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })
                : many
                  ? d.slice(8)
                  : formatDayShort(d)
            }
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={data.length > 31 ? 28 : 8}
          />
          <YAxis
            ticks={ticks}
            domain={[0, ticks[ticks.length - 1]!]}
            tickFormatter={formatHoursAxis}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]!.payload as Record<string, number>;
              const rows = [...series]
                .filter((s) => Number(row[s.key]) > 0)
                .map((s) => ({
                  label: s.label,
                  color: s.color,
                  value: formatDuration(Number(row[s.key])),
                }));
              return (
                <TooltipBox
                  title={formatDayLong(String(label))}
                  rows={rows}
                  footer={`Total ${formatDuration(total(row))}`}
                />
              );
            }}
          />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              stackId="a"
              fill={s.color}
              shape={shape}
              isAnimationActive
              animationDuration={300}
              animationEasing="ease-out"
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      {series.length > 1 && (
        <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
      )}
    </div>
  );
}

/** Table view of the same data (accessibility / exact values). */
export function DailyTable({
  data,
  series,
}: {
  data: Record<string, number | string>[];
  series: DailySeries[];
}) {
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-surface text-ink-3">
          <tr>
            <th className="py-1.5 pr-3 font-medium">Day</th>
            {series.map((s) => (
              <th key={s.key} className="py-1.5 pr-3 font-medium">
                {s.label}
              </th>
            ))}
            <th className="py-1.5 font-medium">Total</th>
          </tr>
        </thead>
        <tbody className="num text-ink-2">
          {data.map((d) => {
            const total = series.reduce((s, x) => s + (Number(d[x.key]) || 0), 0);
            return (
              <tr key={String(d.day)} className="border-t border-line">
                <td className="py-1.5 pr-3 text-ink">{formatDayShort(String(d.day))}</td>
                {series.map((s) => (
                  <td key={s.key} className="py-1.5 pr-3">
                    {Number(d[s.key]) ? formatDuration(Number(d[s.key])) : "—"}
                  </td>
                ))}
                <td className="py-1.5 text-ink">{total ? formatDuration(total) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---- Ranked bar list (one measure, one color, values printed) ----------------------

export function BarList({
  items,
  empty = "Nothing yet.",
  format = formatDuration,
  limit = 8,
  color = "var(--accent)",
}: {
  items: { key: string; label: ReactNode; value: number; hint?: string }[];
  empty?: string;
  format?: (v: number) => string;
  limit?: number;
  color?: string;
}) {
  if (items.length === 0) return <Empty>{empty}</Empty>;
  const shown = items.slice(0, limit);
  const max = Math.max(...shown.map((i) => i.value), 1);
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <ul className="space-y-2.5">
      {shown.map((i) => (
        <li key={i.key} className="group" title={i.hint}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0 truncate text-ink">{i.label}</span>
            <span className="num shrink-0 text-ink-2">
              {format(i.value)}
              <span className="ml-1.5 text-ink-3">
                {total > 0 ? `${Math.round((i.value / total) * 100)}%` : ""}
              </span>
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2">
            <div
              className="h-full rounded-full transition-opacity group-hover:opacity-80"
              style={{ width: `${(i.value / max) * 100}%`, background: color }}
            />
          </div>
        </li>
      ))}
      {items.length > limit && <li className="text-xs text-ink-3">+{items.length - limit} more</li>}
    </ul>
  );
}

// ---- Heatmaps (sequential, one hue) -------------------------------------------------

const SEQ = ["var(--seq-1)", "var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)"];
function seqColor(value: number, max: number): string {
  if (value <= 0 || max <= 0) return "var(--seq-0)";
  const idx = Math.min(SEQ.length - 1, Math.floor((value / max) * SEQ.length));
  return SEQ[idx]!;
}

function SeqLegend() {
  return (
    <div className="flex items-center gap-1 text-[11px] text-ink-3">
      Less
      {["var(--seq-0)", ...SEQ].map((c) => (
        <span
          key={c}
          className="inline-block size-2.5 rounded-[2px]"
          style={{ background: c }}
          aria-hidden
        />
      ))}
      More
    </div>
  );
}

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function HourHeatmap({
  cells,
}: {
  cells: { dow: number; hour: number; seconds: number }[];
}) {
  const [hover, setHover] = useState<string | null>(null);
  const grid = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.seconds]));
  const max = Math.max(0, ...cells.map((c) => c.seconds));
  if (max === 0) return <Empty>Your weekly rhythm appears once you have some activity.</Empty>;
  return (
    <div>
      <div
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: "32px repeat(24, minmax(0, 1fr))" }}
      >
        {DOW.map((d, i) => (
          <div key={d} className="contents">
            <div className="flex items-center text-[11px] text-ink-3">{d}</div>
            {Array.from({ length: 24 }, (_, h) => {
              const v = grid.get(`${i + 1}-${h}`) ?? 0;
              const text = `${d} ${String(h).padStart(2, "0")}:00 — ${v ? formatDuration(v) : "no activity"}`;
              return (
                <div
                  key={h}
                  className="aspect-square rounded-[3px] outline-offset-1 hover:outline hover:outline-2 hover:outline-[var(--text-primary)]"
                  style={{ background: seqColor(v, max) }}
                  onMouseEnter={() => setHover(text)}
                  onMouseLeave={() => setHover(null)}
                  aria-label={text}
                  role="img"
                />
              );
            })}
          </div>
        ))}
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="text-center text-[10px] text-ink-3">
            {h % 6 === 0 ? h : ""}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="num min-h-4 text-xs text-ink-2">
          {hover ?? "Hover a cell for details"}
        </span>
        <SeqLegend />
      </div>
    </div>
  );
}

export function CalendarHeatmap({
  days,
  today,
}: {
  days: { day: string; seconds: number }[];
  today: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const map = new Map(days.map((d) => [d.day, d.seconds]));
  const max = Math.max(0, ...days.map((d) => d.seconds));
  // 53 columns of weeks ending with the current week; rows Mon..Sun.
  const end = new Date(`${today}T00:00:00Z`);
  const endDow = (end.getUTCDay() + 6) % 7;
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - endDow - 52 * 7);
  const weeks: string[][] = [];
  for (let w = 0; w < 53; w++) {
    const col: string[] = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start);
      dt.setUTCDate(start.getUTCDate() + w * 7 + d);
      col.push(dt.toISOString().slice(0, 10));
    }
    weeks.push(col);
  }
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="flex gap-[3px]" style={{ minWidth: 53 * 13 }}>
          {weeks.map((col, w) => (
            <div key={w} className="flex flex-col gap-[3px]">
              {col.map((day) => {
                const future = day > today;
                const v = map.get(day) ?? 0;
                const text = `${formatDayLong(day)} — ${v ? formatDuration(v) : "no activity"}`;
                return (
                  <div
                    key={day}
                    className="size-[10px] rounded-[2px] hover:outline hover:outline-2 hover:outline-[var(--text-primary)]"
                    style={{ background: future ? "transparent" : seqColor(v, max) }}
                    onMouseEnter={() => !future && setHover(text)}
                    onMouseLeave={() => setHover(null)}
                    role={future ? undefined : "img"}
                    aria-label={future ? undefined : text}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="num min-h-4 text-xs text-ink-2">{hover ?? "Hover a day for details"}</span>
        <SeqLegend />
      </div>
    </div>
  );
}

// ---- Day timeline --------------------------------------------------------------------

export function Timeline({
  spans,
  day,
  timezone,
}: {
  spans: {
    start: string;
    end: string;
    project: string | null;
    category: string;
    seconds: number;
  }[];
  day: string;
  timezone: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  if (spans.length === 0) return <Empty>No activity recorded on this day.</Empty>;
  // Offsets are computed from the local wall-clock time in the profile timezone.
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const minuteOfDay = (iso: string) => {
    const [h, m] = fmt.format(new Date(iso)).split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const cats = CATEGORY_ORDER.filter((c) => spans.some((s) => s.category === c));
  return (
    <div>
      <div
        className="relative h-10 rounded-md bg-surface-2"
        aria-label={`Activity timeline for ${day}`}
      >
        {spans.map((s, i) => {
          const a = minuteOfDay(s.start);
          let b = minuteOfDay(s.end);
          if (b < a) b = 1440;
          const left = (a / 1440) * 100;
          const width = Math.max(((b - a) / 1440) * 100, 0.25);
          const text = `${fmt.format(new Date(s.start))}–${fmt.format(new Date(s.end))} · ${s.project ?? "No project"} · ${categoryLabel(s.category)} · ${formatDuration(s.seconds)}`;
          return (
            <div
              key={i}
              className="absolute top-1 bottom-1 rounded-[3px] ring-[var(--surface-1)] hover:ring-2"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                background: categoryColor(s.category),
              }}
              onMouseEnter={() => setHover(text)}
              onMouseLeave={() => setHover(null)}
              role="img"
              aria-label={text}
            />
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-3">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h}>{String(h).padStart(2, "0")}</span>
        ))}
      </div>
      <div className="num mt-2 min-h-4 text-xs text-ink-2">
        {hover ?? "Hover a block for details"}
      </div>
      <Legend items={cats.map((c) => ({ label: categoryLabel(c), color: categoryColor(c) }))} />
    </div>
  );
}

// ---- Composition (parts of one whole) --------------------------------------------------

export function Composition({
  parts,
}: {
  parts: { label: string; value: number; color: string }[];
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total === 0) return <Empty>No edits recorded in this range.</Empty>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <div
              key={p.label}
              style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
              title={`${p.label}: ${formatNumber(p.value)}`}
            />
          ))}
      </div>
      <Legend
        items={parts.map((p) => ({
          label: p.label,
          color: p.color,
          value: `${formatNumber(p.value)} · ${Math.round((p.value / total) * 100)}%`,
        }))}
      />
    </div>
  );
}

// ---- Diagnostics trend (status colors: errors / warnings, always labeled) --------------

export function DiagnosticsChart({
  points,
  timezone,
}: {
  points: { time: string; errors: number | null; warnings: number | null }[];
  timezone: string;
}) {
  if (points.length === 0) return <Empty>No diagnostics snapshots yet.</Empty>;
  const fmt = new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const data = points.map((p) => ({ t: p.time, errors: p.errors ?? 0, warnings: p.warnings ?? 0 }));
  return (
    <div>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis
            dataKey="t"
            tickFormatter={(t: string) => fmt.format(new Date(t))}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            minTickGap={40}
          />
          <YAxis
            allowDecimals={false}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={fmt.format(new Date(String(label)))}
                  rows={[
                    {
                      label: "Errors",
                      color: "var(--critical)",
                      value: String(payload[0]!.payload.errors),
                    },
                    {
                      label: "Warnings",
                      color: "var(--warning)",
                      value: String(payload[0]!.payload.warnings),
                    },
                  ]}
                />
              ) : null
            }
          />
          <Line
            type="monotone"
            dataKey="errors"
            stroke="var(--critical)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="warnings"
            stroke="var(--warning)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <Legend
        items={[
          { label: "Errors", color: "var(--critical)" },
          { label: "Warnings", color: "var(--warning)" },
        ]}
      />
    </div>
  );
}
