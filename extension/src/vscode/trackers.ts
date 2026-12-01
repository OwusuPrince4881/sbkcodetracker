import * as vscode from "vscode";
import type { EventKind, Item, TrackerEvent } from "../../../supabase/functions/_shared/contract";
import { commandName } from "../core/privacy";
import { uuidv7 } from "../core/uuid";
import type { ActivityMonitor } from "./activity";
import type { TrackerConfig } from "./config";
import type { ProjectInfo, ProjectResolver } from "./project";

const DIAGNOSTICS_INTERVAL_MS = 5 * 60_000;
const DIAGNOSTICS_REPEAT_MS = 30 * 60_000;

export interface TrackerDeps {
  emit(items: Item[]): void;
  config(): TrackerConfig;
  resolver: ProjectResolver;
  monitor: ActivityMonitor;
  isPaused(): boolean;
  now?: () => number;
}

type EventData = TrackerEvent["data"];

/** Debug sessions, tasks, terminal commands, diagnostics and file operations. */
export function registerTrackers(deps: TrackerDeps): vscode.Disposable[] {
  const now = deps.now ?? Date.now;
  const tracking = () => deps.config().enabled && !deps.isPaused();
  const projectOf = (uri: vscode.Uri | undefined): ProjectInfo | undefined =>
    uri ? deps.resolver.resolve(uri) : undefined;
  const excluded = (p: ProjectInfo | undefined) => deps.resolver.isExcluded(undefined, p);
  const iso = (t: number) => new Date(t).toISOString();
  const event = (
    kind: EventKind,
    startedAt: number,
    endedAt: number | null,
    project: ProjectInfo | undefined,
    data: EventData,
  ): TrackerEvent => ({
    type: "event",
    id: uuidv7(startedAt),
    kind,
    started_at: iso(startedAt),
    ended_at: endedAt === null ? null : iso(Math.max(endedAt, startedAt)),
    project: project?.name ?? null,
    project_key: project?.key ?? null,
    data,
  });

  const subs: vscode.Disposable[] = [];

  // ---- Debug sessions (top-level only) ------------------------------------------
  const debugStarts = new Map<string, number>();
  subs.push(
    vscode.debug.onDidStartDebugSession((s) => {
      if (s.parentSession) return;
      debugStarts.set(s.id, now());
      deps.monitor.debugStarted();
    }),
    vscode.debug.onDidTerminateDebugSession((s) => {
      const start = debugStarts.get(s.id);
      if (start === undefined) return;
      debugStarts.delete(s.id);
      deps.monitor.debugEnded();
      if (!tracking() || !deps.config().debugEnabled) return;
      const project = projectOf(s.workspaceFolder?.uri);
      if (excluded(project)) return;
      deps.emit([
        event("debug_session", start, now(), project, {
          type: s.type.slice(0, 60),
          request: String(s.configuration.request ?? "").slice(0, 20),
        }),
      ]);
    }),
  );

  // ---- Tasks (build/test runs) ---------------------------------------------------
  const taskStarts = new Map<vscode.TaskExecution, number>();
  subs.push(
    vscode.tasks.onDidStartTaskProcess((e) => {
      taskStarts.set(e.execution, now());
      deps.monitor.taskStarted(e.execution, e.execution.task.isBackground);
    }),
    vscode.tasks.onDidEndTaskProcess((e) => {
      deps.monitor.taskEnded(e.execution);
      const start = taskStarts.get(e.execution);
      if (start === undefined) return;
      taskStarts.delete(e.execution);
      if (!tracking() || !deps.config().tasksEnabled) return;
      const task = e.execution.task;
      const scope = task.scope;
      const project =
        typeof scope === "object" && scope !== null ? projectOf(scope.uri) : undefined;
      if (excluded(project)) return;
      deps.emit([
        event("task_run", start, now(), project, {
          name: task.name.slice(0, 100),
          source: task.source.slice(0, 60),
          group: task.group?.id ?? null,
          exit_code: e.exitCode ?? null,
          background: task.isBackground,
        }),
      ]);
    }),
  );

  // ---- Terminal commands (shell integration; names only, never arguments) ------
  const execStarts = new WeakMap<vscode.TerminalShellExecution, { at: number; cwd?: vscode.Uri }>();
  subs.push(
    vscode.window.onDidStartTerminalShellExecution((e) => {
      const cwd = e.execution.cwd ?? e.shellIntegration.cwd;
      execStarts.set(e.execution, { at: now(), cwd });
      deps.monitor.terminalCommandStarted(cwd);
    }),
    vscode.window.onDidEndTerminalShellExecution((e) => {
      deps.monitor.terminalCommandEnded();
      const start = execStarts.get(e.execution);
      if (!start || !tracking() || !deps.config().terminalEnabled) return;
      const name = commandName(e.execution.commandLine.value);
      if (!name) return;
      const project = projectOf(start.cwd);
      if (excluded(project)) return;
      deps.emit([
        event("terminal_command", start.at, now(), project, {
          command: name,
          exit_code: e.exitCode ?? null,
        }),
      ]);
    }),
  );

  // ---- Diagnostics snapshots -----------------------------------------------------
  const lastSignature = new Map<string, string>();
  const lastEmitted = new Map<string, number>();
  const diagnosticsTimer = setInterval(() => {
    if (!tracking() || !deps.config().diagnosticsEnabled) return;
    const t = now();
    if (t - deps.monitor.lastInputAt > DIAGNOSTICS_INTERVAL_MS) return;
    const perProject = new Map<
      string,
      { project: ProjectInfo; errors: number; warnings: number }
    >();
    for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
      if (uri.scheme !== "file" || diagnostics.length === 0) continue;
      const project = projectOf(uri);
      if (!project || excluded(project)) continue;
      const entry = perProject.get(project.key) ?? { project, errors: 0, warnings: 0 };
      for (const d of diagnostics) {
        if (d.severity === vscode.DiagnosticSeverity.Error) entry.errors++;
        else if (d.severity === vscode.DiagnosticSeverity.Warning) entry.warnings++;
      }
      perProject.set(project.key, entry);
    }
    const items: Item[] = [];
    for (const { project, errors, warnings } of perProject.values()) {
      const signature = `${errors}/${warnings}`;
      if (
        lastSignature.get(project.key) === signature &&
        t - (lastEmitted.get(project.key) ?? 0) < DIAGNOSTICS_REPEAT_MS
      ) {
        continue;
      }
      lastSignature.set(project.key, signature);
      lastEmitted.set(project.key, t);
      items.push(event("diagnostics", t, null, project, { errors, warnings }));
    }
    if (items.length > 0) deps.emit(items);
  }, DIAGNOSTICS_INTERVAL_MS);
  subs.push({ dispose: () => clearInterval(diagnosticsTimer) });

  // ---- File operations -----------------------------------------------------------
  const fileOp = (kind: EventKind, uris: readonly vscode.Uri[]) => {
    if (!tracking()) return;
    const groups = new Map<string, { project: ProjectInfo | undefined; count: number }>();
    for (const uri of uris) {
      if (uri.scheme !== "file") continue;
      const project = projectOf(uri);
      if (excluded(project)) continue;
      const k = project?.key ?? "";
      const g = groups.get(k) ?? { project, count: 0 };
      g.count++;
      groups.set(k, g);
    }
    const t = now();
    const items = [...groups.values()].map((g) =>
      event(kind, t, null, g.project, { count: g.count }),
    );
    if (items.length > 0) deps.emit(items);
  };
  subs.push(
    vscode.workspace.onDidCreateFiles((e) => fileOp("file_create", e.files)),
    vscode.workspace.onDidDeleteFiles((e) => fileOp("file_delete", e.files)),
    vscode.workspace.onDidRenameFiles((e) =>
      fileOp(
        "file_rename",
        e.files.map((f) => f.newUri),
      ),
    ),
  );

  return subs;
}
