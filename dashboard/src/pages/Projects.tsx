import { Link } from "react-router";
import { Card, Empty, ErrorNote, Skeleton } from "../components/ui";
import { useRange, useSummary } from "../lib/api";
import { formatDuration } from "../lib/format";

export function Projects() {
  const range = useRange();
  const summary = useSummary(range);
  if (summary.error) return <ErrorNote error={summary.error} />;
  if (!summary.data) return <Skeleton className="h-72" />;
  const projects = summary.data.by_project;
  const total = summary.data.total_seconds;
  const max = Math.max(1, ...projects.map((p) => p.seconds));

  return (
    <Card
      title={`${projects.length} project${projects.length === 1 ? "" : "s"}`}
      subtitle={`${formatDuration(total)} in this range`}
    >
      {projects.length === 0 ? (
        <Empty>No projects in this range.</Empty>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-ink-3">
            <tr>
              <th className="pb-2 font-medium">Project</th>
              <th className="w-1/3 pb-2 font-medium">
                <span className="sr-only">Share</span>
              </th>
              <th className="pb-2 text-right font-medium">Time</th>
              <th className="pb-2 text-right font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.project_key ?? "none"} className="border-t border-line">
                <td className="py-2.5 pr-3">
                  {p.project_key ? (
                    <Link
                      className="font-medium text-ink hover:underline"
                      to={`/app/projects/${encodeURIComponent(p.project_key)}`}
                    >
                      {p.project ?? "Unnamed"}
                    </Link>
                  ) : (
                    <span className="text-ink-2">Files outside a project</span>
                  )}
                  <div className="text-xs text-ink-3">
                    {p.languages} language{p.languages === 1 ? "" : "s"}
                  </div>
                </td>
                <td className="py-2.5 pr-3">
                  <div className="h-1.5 rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${(p.seconds / max) * 100}%` }}
                    />
                  </div>
                </td>
                <td className="num py-2.5 text-right text-ink">{formatDuration(p.seconds)}</td>
                <td className="num py-2.5 text-right text-ink-2">
                  {total ? Math.round((p.seconds / total) * 100) : 0}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
