import { useEffect, useState } from "react";
import { CalendarHeatmap } from "../components/charts";
import { Button, Card, ErrorNote, Meter, Skeleton, StatTile } from "../components/ui";
import { useProfile, useStreaks, useUpdateProfile } from "../lib/api";
import { formatDuration, formatPercent } from "../lib/format";

export function Goals() {
  const streaks = useStreaks();
  const profile = useProfile();
  const update = useUpdateProfile();
  const [goal, setGoal] = useState(120);
  const [streakMin, setStreakMin] = useState(15);

  useEffect(() => {
    if (profile.data) {
      setGoal(profile.data.daily_goal_minutes);
      setStreakMin(profile.data.streak_min_minutes);
    }
  }, [profile.data]);

  if (streaks.error) return <ErrorNote error={streaks.error} />;
  if (!streaks.data) return <Skeleton className="h-72" />;
  const st = streaks.data;
  const dirty =
    profile.data &&
    (goal !== profile.data.daily_goal_minutes || streakMin !== profile.data.streak_min_minutes);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface px-5 py-4">
          <div className="text-xs font-medium text-ink-3">Today</div>
          <div className="num mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatDuration(st.today_seconds)}
          </div>
          <div className="mt-2 space-y-1">
            <Meter value={st.today_seconds} max={st.goal_seconds} label="Daily goal progress" />
            <div className="text-xs text-ink-2">
              {st.goal_seconds === 0
                ? "No daily goal set"
                : st.today_seconds >= st.goal_seconds
                  ? "✓ Goal reached"
                  : `${formatPercent(st.today_seconds, st.goal_seconds)} of ${formatDuration(st.goal_seconds)}`}
            </div>
          </div>
        </div>
        <StatTile
          label="Current streak"
          value={`${st.current_streak} day${st.current_streak === 1 ? "" : "s"}`}
          sub={`a day counts at ≥ ${formatDuration(st.streak_min_seconds)}`}
        />
        <StatTile
          label="Longest streak"
          value={`${st.longest_streak} day${st.longest_streak === 1 ? "" : "s"}`}
          sub="in the last year"
        />
        <StatTile
          label="Goal met"
          value={`${st.goal_days} day${st.goal_days === 1 ? "" : "s"}`}
          sub={`of ${st.active_days} active days this year`}
        />
      </div>

      <Card title="The last 12 months" subtitle={`Days in ${st.timezone}`}>
        <CalendarHeatmap days={st.calendar} today={st.today} />
      </Card>

      <Card title="Targets">
        <form
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate({ daily_goal_minutes: goal, streak_min_minutes: streakMin });
          }}
        >
          <label className="text-xs font-medium text-ink-2">
            Daily goal (minutes, 0 = none)
            <input
              type="number"
              min={0}
              max={1440}
              step={15}
              value={goal}
              onChange={(e) => setGoal(Math.max(0, Math.min(1440, Number(e.target.value))))}
              className="num mt-1 block w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink"
            />
          </label>
          <label className="text-xs font-medium text-ink-2">
            Minimum for a streak day (minutes)
            <input
              type="number"
              min={1}
              max={1440}
              step={5}
              value={streakMin}
              onChange={(e) => setStreakMin(Math.max(1, Math.min(1440, Number(e.target.value))))}
              className="num mt-1 block w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink"
            />
          </label>
          <Button type="submit" variant="primary" disabled={!dirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
        </form>
        {update.error && (
          <div className="mt-3">
            <ErrorNote error={update.error} />
          </div>
        )}
      </Card>
    </div>
  );
}
