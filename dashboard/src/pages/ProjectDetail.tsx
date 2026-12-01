import { Link, useParams } from "react-router";
import { BarList } from "../components/charts";
import { Card, ErrorNote, Skeleton, StatTile } from "../components/ui";
import { useActivity, useRange, useSummary } from "../lib/api";
import { categoryLabel, formatDuration, formatNumber } from "../lib/format";
import { DailyCard } from "./Overview";
import { CommitsTable } from "./Activity";

export function ProjectDetail() {
  const key = decodeURIComponent(useParams().key ?? "");
  const range = useRange();
  const summary = useSummary(range, key);
  const activity = useActivity(range, key);

  if (summary.error) return <ErrorNote error={summary.error} />;
  if (!summary.data) return <Skeleton className="h-72" />;
  const s = summary.data;
  const name = s.by_project[0]?.project ?? "Project";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-ink-2">
        <Link to={`/app/projects`} className="hover:text-ink hover:underline">
          Projects
        </Link>
        <span aria-hidden>/</span>
        <span className="font-medium text-ink">{name}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Time" value={formatDuration(s.total_seconds)} />
        <StatTile
          label="Lines"
          value={`+${formatNumber(s.edits.lines_added)}`}
          sub={`−${formatNumber(s.edits.lines_removed)} removed`}
        />
        <StatTile
          label="Commits"
          value={formatNumber(s.commits.count)}
          sub={`+${formatNumber(s.commits.insertions)} / −${formatNumber(s.commits.deletions)}`}
        />
        <StatTile label="Files touched" value={formatNumber(s.edits.files)} />
      </div>
      <DailyCard summary={s} from={range.from} to={range.to} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Top files">
          <BarList
            items={s.by_entity.map((f) => ({
              key: f.entity,
              label: <span className="font-mono text-[11px]">{f.entity}</span>,
              value: f.seconds,
              hint: f.entity,
            }))}
          />
        </Card>
        <Card title="Languages">
          <BarList
            items={s.by_language.map((l) => ({
              key: l.language,
              label: l.language,
              value: l.seconds,
            }))}
          />
        </Card>
        <Card title="Branches">
          <BarList
            items={s.by_branch.map((b) => ({ key: b.branch, label: b.branch, value: b.seconds }))}
            empty="No branch data."
          />
        </Card>
      </div>
      <Card title="Activity">
        <BarList
          items={s.by_category.map((c) => ({
            key: c.category,
            label: categoryLabel(c.category),
            value: c.seconds,
          }))}
        />
      </Card>
      <Card title="Commits">
        {activity.data ? <CommitsTable commits={activity.data.commits} /> : <Skeleton />}
      </Card>
    </div>
  );
}
