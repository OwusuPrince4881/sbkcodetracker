import { BarList, DiagnosticsChart } from "../components/charts";
import { Card, Empty, ErrorNote, Skeleton, StatTile } from "../components/ui";
import { useActivity, useRange, type Activity as ActivityData } from "../lib/api";
import { formatDuration, formatNumber, formatRelative } from "../lib/format";

export function CommitsTable({ commits }: { commits: ActivityData["commits"] }) {
  if (commits.length === 0) return <Empty>No commits in this range.</Empty>;
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-surface text-xs text-ink-3">
          <tr>
            <th className="pb-2 font-medium">Commit</th>
            <th className="pb-2 font-medium">Project</th>
            <th className="pb-2 text-right font-medium">Changes</th>
            <th className="pb-2 text-right font-medium">When</th>
          </tr>
        </thead>
        <tbody>
          {commits.map((c) => (
            <tr key={`${c.project_key}-${c.sha}`} className="border-t border-line align-top">
              <td className="py-2 pr-3">
                <code className="text-xs text-accent-ink">{c.sha.slice(0, 7)}</code>
                {c.message && (
                  <div className="max-w-md truncate text-xs text-ink-2">{c.message}</div>
                )}
              </td>
              <td className="py-2 pr-3 text-ink-2">
                {c.project ?? "—"}
                {c.branch && <span className="text-ink-3"> · {c.branch}</span>}
              </td>
              <td className="num py-2 text-right text-xs">
                <span className="text-good">+{formatNumber(c.insertions)}</span>{" "}
                <span className="text-critical">−{formatNumber(c.deletions)}</span>
                <div className="text-ink-3">{c.files_changed} files</div>
              </td>
              <td
                className="py-2 text-right text-xs text-ink-2"
                title={new Date(c.authored_at).toLocaleString()}
              >
                {formatRelative(c.authored_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PassRate({ runs, failures }: { runs: number; failures: number }) {
  const ok = runs - failures;
  const all = failures === 0;
  return (
    <span className={`num text-xs ${all ? "text-good" : "text-critical"}`}>
      {all ? "✓" : "✕"} {ok}/{runs} passed
    </span>
  );
}

export function Activity() {
  const range = useRange();
  const activity = useActivity(range);
  if (activity.error) return <ErrorNote error={activity.error} />;
  if (!activity.data) return <Skeleton className="h-72" />;
  const a = activity.data;
  const taskRuns = a.tasks.reduce((s, t) => s + t.runs, 0);
  const taskFailures = a.tasks.reduce((s, t) => s + t.failures, 0);
  const terminalRuns = a.terminal.reduce((s, t) => s + t.runs, 0);

  return (
    <div className="space-y-4">
      {a.dropped_items > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-critical/40 bg-critical/10 px-4 py-3 text-sm text-critical"
        >
          ⚠ {formatNumber(a.dropped_items)} activity items were dropped because a device's offline
          queue hit its size limit.
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Commits"
          value={formatNumber(a.commits.length)}
          sub={`files: ${a.files.created} created · ${a.files.deleted} deleted · ${a.files.renamed} renamed`}
        />
        <StatTile
          label="Debug sessions"
          value={formatNumber(a.debug.sessions)}
          sub={`${formatDuration(a.debug.seconds)} total`}
        />
        <StatTile
          label="Task runs"
          value={formatNumber(taskRuns)}
          sub={
            taskRuns
              ? `${Math.round(((taskRuns - taskFailures) / taskRuns) * 100)}% succeeded`
              : "builds, tests…"
          }
        />
        <StatTile
          label="Terminal commands"
          value={formatNumber(terminalRuns)}
          sub={`${a.terminal.length} distinct · names only`}
        />
      </div>

      <Card title="Commits">
        <CommitsTable commits={a.commits} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Builds & tests" subtitle="Task runs and their outcome">
          {a.tasks.length === 0 ? (
            <Empty>
              No task runs. Tasks started from VS Code (build, test, npm scripts) show up here.
            </Empty>
          ) : (
            <ul className="divide-y divide-line">
              {a.tasks.map((t) => (
                <li
                  key={`${t.name}-${t.group}`}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate text-ink">{t.name ?? "Unnamed task"}</div>
                    <div className="text-xs text-ink-3">
                      {t.group ?? "task"} · avg {formatDuration(t.avg_seconds ?? 0)}
                    </div>
                  </div>
                  <PassRate runs={t.runs} failures={t.failures} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Terminal" subtitle="Most-run commands (names only)">
          <BarList
            items={a.terminal.map((t) => ({
              key: t.command,
              label: (
                <span>
                  <code className="text-xs">{t.command}</code>
                  {t.failures > 0 && (
                    <span className="ml-2 text-xs text-critical">✕ {t.failures} failed</span>
                  )}
                </span>
              ),
              value: t.runs,
            }))}
            format={(v) => `${formatNumber(v)}×`}
            empty="No terminal commands recorded (needs shell integration)."
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Problems over time" subtitle="Errors and warnings in your workspace">
          <DiagnosticsChart points={a.diagnostics} timezone={range.timezone} />
        </Card>
        <Card title="Debugging" subtitle="Sessions by debugger">
          <BarList
            items={a.debug.by_type.map((d) => ({ key: d.type, label: d.type, value: d.sessions }))}
            format={(v) => `${formatNumber(v)}×`}
            empty="No debug sessions."
          />
        </Card>
      </div>
    </div>
  );
}
