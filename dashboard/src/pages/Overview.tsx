import { useState, type CSSProperties } from "react";
import { AnimatedValue } from "../components/motion";
import { Pip } from "../components/Pip";
import { Link } from "react-router";
import {
  BarList,
  buildDaily,
  categoryColor,
  Composition,
  DailyChart,
  DailyTable,
  HourHeatmap,
  Timeline,
} from "../components/charts";
import { Card, ErrorNote, Meter, Skeleton, StatTile, Toggle } from "../components/ui";
import { useRange, useStreaks, useSummary, useTimeline, type Summary } from "../lib/api";
import { categoryLabel, formatDuration, formatNumber, formatPercent } from "../lib/format";
import { eachDay } from "../lib/range";

export function DailyCard({ summary, from, to }: { summary: Summary; from: string; to: string }) {
  const [by, setBy] = useState("project");
  const [view, setView] = useState("chart");
  const daily =
    by === "project"
      ? buildDaily(
          summary.by_day_project.map((r) => ({
            day: r.day,
            key: r.project_key ?? "none",
            label: r.project ?? "No project",
            seconds: r.seconds,
          })),
          from,
          to,
        )
      : buildDaily(
          summary.by_day_category.map((r) => ({
            day: r.day,
            key: r.category,
            label: categoryLabel(r.category),
            seconds: r.seconds,
          })),
          from,
          to,
          7,
          (key) => categoryColor(key),
        );
  return (
    <Card
      i={4}
      title="Daily coding time"
      subtitle={`${formatDuration(summary.total_seconds)} total`}
      action={
        <div className="flex gap-2">
          <Toggle
            label="Group by"
            value={by}
            onChange={setBy}
            options={[
              { id: "project", label: "Projects" },
              { id: "category", label: "Activity" },
            ]}
          />
          <Toggle
            label="View"
            value={view}
            onChange={setView}
            options={[
              { id: "chart", label: "Chart" },
              { id: "table", label: "Table" },
            ]}
          />
        </div>
      }
    >
      {view === "chart" ? (
        <DailyChart data={daily.data} series={daily.series} />
      ) : (
        <DailyTable data={daily.data} series={daily.series} />
      )}
    </Card>
  );
}

export function Overview() {
  const range = useRange();
  const summary = useSummary(range);
  const streaks = useStreaks();
  const timeline = useTimeline(range.to);

  if (summary.error) return <ErrorNote error={summary.error} />;
  if (!summary.data || !streaks.data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  const s = summary.data;
  const st = streaks.data;
  const days = eachDay(range.from, range.to).length;
  const activeDays = s.by_day.filter((d) => d.seconds > 0).length;
  const e = s.edits;

  return (
    <div className="space-y-4">
      {st.active_days === 0 && (
        <section className="enter flex flex-col items-center gap-6 rounded-lg border border-dashed border-line-strong bg-surface p-6 sm:flex-row">
          <Pip state="sleeping" size={120} />
          <div className="text-center sm:text-left">
            <h2 className="text-base font-semibold text-ink">
              Pip is waiting for your first line of code
            </h2>
            <p className="mt-1 max-w-md text-sm text-ink-2">
              Connect an editor and this dashboard wakes up within a minute of you typing.
            </p>
            <Link
              to="/app/welcome"
              className="press mt-4 inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-white hover:brightness-110"
            >
              Connect an editor →
            </Link>
          </div>
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          i={0}
          label="Total"
          value={<AnimatedValue value={s.total_seconds} format={formatDuration} />}
          sub={`${activeDays} of ${days} day${days === 1 ? "" : "s"} active`}
        />
        <StatTile
          i={1}
          label="Daily average"
          value={
            <AnimatedValue
              value={activeDays ? s.total_seconds / activeDays : 0}
              format={formatDuration}
            />
          }
          sub="on active days"
        />
        <div
          className="enter lift rounded-lg border border-line bg-surface px-5 py-4"
          style={{ "--i": 2 } as CSSProperties}
        >
          <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-3">Today</div>
          <div className="num mt-2 text-[26px] font-medium leading-none text-ink">
            <AnimatedValue value={st.today_seconds} format={formatDuration} />
          </div>
          {st.goal_seconds > 0 && (
            <div className="mt-3 space-y-1.5">
              <Meter value={st.today_seconds} max={st.goal_seconds} label="Daily goal progress" />
              <div className="text-xs text-ink-2">
                {st.today_seconds >= st.goal_seconds
                  ? "✓ Goal reached"
                  : `${formatPercent(st.today_seconds, st.goal_seconds)} of ${formatDuration(st.goal_seconds)} goal`}
              </div>
            </div>
          )}
        </div>
        <StatTile
          i={3}
          label="Current streak"
          value={`${st.current_streak} day${st.current_streak === 1 ? "" : "s"}`}
          sub={`Longest: ${st.longest_streak}`}
        />
      </div>

      <DailyCard summary={s} from={range.from} to={range.to} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card i={5} title="Languages">
          <BarList
            items={s.by_language.map((l) => ({
              key: l.language,
              label: l.language,
              value: l.seconds,
            }))}
          />
        </Card>
        <Card i={6} title="Activity">
          <BarList
            items={s.by_category.map((c) => ({
              key: c.category,
              label: categoryLabel(c.category),
              value: c.seconds,
            }))}
          />
        </Card>
        <Card i={7} title="Projects">
          <BarList
            items={s.by_project.map((p) => ({
              key: p.project_key ?? "none",
              label: p.project_key ? (
                <Link
                  to={`/app/projects/${encodeURIComponent(p.project_key)}`}
                  className="hover:underline"
                >
                  {p.project ?? "Unnamed"}
                </Link>
              ) : (
                "No project"
              ),
              value: p.seconds,
            }))}
          />
        </Card>
      </div>

      <Card
        i={8}
        title={`Timeline · ${range.to === st.today ? "today" : range.to}`}
        subtitle={`Times in ${range.timezone}`}
      >
        {timeline.data ? (
          <Timeline spans={timeline.data} day={range.to} timezone={range.timezone} />
        ) : (
          <Skeleton className="h-16" />
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card i={8} title="Weekly rhythm" subtitle="When you code, by weekday and hour">
          <HourHeatmap cells={s.by_hour} />
        </Card>
        <Card i={9} title="How code got into your files" subtitle="Characters inserted">
          <Composition
            parts={[
              { label: "Typed", value: e.chars_typed, color: "var(--series-1)" },
              { label: "Pasted", value: e.chars_pasted, color: "var(--series-2)" },
              {
                label: "Bulk inserts (AI, snippets)",
                value: e.chars_bulk,
                color: "var(--series-3)",
              },
            ]}
          />
          <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4 text-xs">
            <div>
              <dt className="text-ink-3">Lines</dt>
              <dd className="num mt-0.5 text-sm text-ink">
                +{formatNumber(e.lines_added)} / −{formatNumber(e.lines_removed)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-3">Commits</dt>
              <dd className="num mt-0.5 text-sm text-ink">{formatNumber(s.commits.count)}</dd>
            </div>
            <div>
              <dt className="text-ink-3">Files touched</dt>
              <dd className="num mt-0.5 text-sm text-ink">{formatNumber(e.files)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card i={10} title="Editors">
          <BarList
            items={s.by_editor.map((x) => ({ key: x.editor, label: x.editor, value: x.seconds }))}
          />
        </Card>
        <Card i={11} title="Devices">
          <BarList
            items={s.by_device.map((d) => ({
              key: d.device_id ?? "unknown",
              label: `${d.name ?? "Unnamed device"} · ${d.editor ?? ""}`,
              value: d.seconds,
            }))}
          />
        </Card>
      </div>
    </div>
  );
}
