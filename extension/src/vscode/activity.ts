import * as vscode from "vscode";
import type { Category, Heartbeat, Item } from "../../../supabase/functions/_shared/contract";
import {
  addDelta,
  classifyChanges,
  emptyDelta,
  isEmptyDelta,
  needsClipboard,
  type ChangeLike,
  type EditDelta,
} from "../core/editStats";
import { HeartbeatGate } from "../core/heartbeatGate";
import { uuidv7 } from "../core/uuid";
import type { TrackerConfig } from "./config";
import { isTrackedUri, type ProjectResolver } from "./project";

/** A write within this window keeps the category at "coding" instead of "reading". */
const WRITE_WINDOW_MS = 120_000;
const PASSIVE_TICK_MS = 60_000;
/** Passive time (debugging/building/terminal running) stops counting after this long without input. */
const PASSIVE_MAX_IDLE_MS = 30 * 60_000;
/** A task only marks time as "building" during its first minutes (dev servers run for hours). */
const BUILDING_WINDOW_MS = 15 * 60_000;

export interface MonitorDeps {
  emit(items: Item[]): void;
  config(): TrackerConfig;
  resolver: ProjectResolver;
  isPaused(): boolean;
  log: vscode.LogOutputChannel;
  now?: () => number;
  /** Test hook: overrides window-focus detection (test windows are often unfocused). */
  isFocused?: () => boolean;
}

interface Pending {
  uri: vscode.Uri;
  languageId: string;
  delta: EditDelta;
}

interface Target {
  uri: vscode.Uri | undefined;
  document?: vscode.TextDocument;
  languageId?: string;
  terminal?: boolean;
}

/**
 * Turns editor signals into heartbeats. Only the focused window produces
 * activity, so several open windows never report the same minute twice.
 */
export class ActivityMonitor implements vscode.Disposable {
  private readonly gate = new HeartbeatGate();
  private readonly pending = new Map<string, Pending>();
  /** Edits to a clean document, held until a dirty-state change confirms they were user edits. */
  private readonly tentative = new Map<
    string,
    { doc: vscode.TextDocument; delta: EditDelta; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly saving = new Set<string>();
  private readonly subs: vscode.Disposable[] = [];
  private readonly tasks = new Map<
    vscode.TaskExecution,
    { startedAt: number; background: boolean }
  >();
  private readonly timer: ReturnType<typeof setInterval>;
  private debugSessions = 0;
  private runningCommands = 0;
  private lastTerminalCwd: vscode.Uri | undefined;
  private lastWriteAt = 0;
  private _lastInputAt = 0;

  constructor(private readonly deps: MonitorDeps) {
    const w = vscode.window;
    const ws = vscode.workspace;
    this.subs.push(
      ws.onDidChangeTextDocument((e) => this.onEdit(e)),
      ws.onWillSaveTextDocument((e) => this.onWillSave(e.document)),
      ws.onDidSaveTextDocument((d) => this.onSave(d)),
      w.onDidChangeTextEditorSelection((e) => this.onEditorSignal(e.textEditor)),
      w.onDidChangeTextEditorVisibleRanges((e) => this.onEditorSignal(e.textEditor)),
      w.onDidChangeActiveTextEditor((e) => e && this.onEditorSignal(e)),
      w.onDidChangeWindowState((s) => this.onWindowState(s)),
    );
    this.timer = setInterval(() => this.passiveTick(), PASSIVE_TICK_MS);
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  get lastInputAt(): number {
    return this._lastInputAt;
  }

  private tracking(): boolean {
    return this.deps.config().enabled && !this.deps.isPaused();
  }

  private focused(): boolean {
    if (this.deps.isFocused) return this.deps.isFocused();
    const state = vscode.window.state as vscode.WindowState & { active?: boolean };
    return state.focused && state.active !== false;
  }

  // ---- signals from other trackers -------------------------------------------------

  debugStarted(): void {
    this.debugSessions++;
    this.touchActive();
  }

  debugEnded(): void {
    this.debugSessions = Math.max(0, this.debugSessions - 1);
  }

  taskStarted(execution: vscode.TaskExecution, background: boolean): void {
    this.tasks.set(execution, { startedAt: this.now(), background });
    if (!background) this.touchActive();
  }

  taskEnded(execution: vscode.TaskExecution): void {
    this.tasks.delete(execution);
  }

  terminalCommandStarted(cwd: vscode.Uri | undefined): void {
    this.runningCommands++;
    if (!this.tracking() || !this.focused()) return;
    this._lastInputAt = this.now();
    this.lastTerminalCwd = cwd ?? vscode.workspace.workspaceFolders?.[0]?.uri;
    this.heartbeat({ uri: this.lastTerminalCwd, terminal: true });
  }

  terminalCommandEnded(): void {
    this.runningCommands = Math.max(0, this.runningCommands - 1);
  }

  // ---- editor events -------------------------------------------------------------

  private onEdit(e: vscode.TextDocumentChangeEvent): void {
    if (e.contentChanges.length === 0) {
      // Dirty-state notification. It follows the first content change after
      // open/save, so it confirms that change was a user edit.
      if (e.document.isDirty) this.confirmTentative(e.document);
      return;
    }
    if (!this.tracking() || !this.focused()) return;
    const doc = e.document;
    if (!isTrackedUri(doc.uri)) return;
    // Only the document the user is looking at: ignores background edits by
    // tools/agents in other files and reloads of files changed on disk.
    if (vscode.window.activeTextEditor?.document !== doc) return;

    const now = this.now();
    this._lastInputAt = now;
    this.lastWriteAt = now;

    // Formatter edits made while saving are not user edits.
    if (!this.saving.has(doc.uri.toString())) {
      const changes: ChangeLike[] = e.contentChanges.map((c) => ({
        text: c.text,
        rangeLength: c.rangeLength,
        rangeLineSpan: c.range.end.line - c.range.start.line,
      }));
      const isUndoRedo = e.reason !== undefined;
      const wasDirty = doc.isDirty;
      const finish = (delta: EditDelta) =>
        wasDirty ? this.record(doc, delta) : this.holdTentative(doc, delta);
      if (!isUndoRedo && needsClipboard(changes)) {
        vscode.env.clipboard.readText().then(
          (clipboard) => finish(classifyChanges(changes, { clipboard, isUndoRedo })),
          () => finish(classifyChanges(changes, { isUndoRedo })),
        );
      } else {
        finish(classifyChanges(changes, { isUndoRedo }));
      }
    }
    this.heartbeat({ uri: doc.uri, document: doc });
  }

  /**
   * A change to a document that was clean is either the first user edit after
   * open/save (the dirty flag lags the change event) or a reload from disk
   * (git checkout, external tool). Only a following dirty-state change or a
   * save confirms it; otherwise it is discarded.
   */
  private holdTentative(doc: vscode.TextDocument, delta: EditDelta): void {
    if (doc.isDirty) {
      this.record(doc, delta);
      return;
    }
    const key = doc.uri.toString();
    const existing = this.tentative.get(key);
    if (existing) {
      addDelta(existing.delta, delta);
      return;
    }
    const timer = setTimeout(() => {
      const t = this.tentative.get(key);
      this.tentative.delete(key);
      if (t && doc.isDirty) this.record(doc, t.delta);
    }, 3_000);
    this.tentative.set(key, { doc, delta: addDelta(emptyDelta(), delta), timer });
  }

  private confirmTentative(doc: vscode.TextDocument): void {
    const key = doc.uri.toString();
    const t = this.tentative.get(key);
    if (!t) return;
    clearTimeout(t.timer);
    this.tentative.delete(key);
    this.record(doc, t.delta);
  }

  private onWillSave(doc: vscode.TextDocument): void {
    const key = doc.uri.toString();
    this.confirmTentative(doc); // only dirty documents are saved
    this.saving.add(key);
    setTimeout(() => this.saving.delete(key), 5_000); // in case the save fails
  }

  private onSave(doc: vscode.TextDocument): void {
    this.saving.delete(doc.uri.toString());
    if (!this.tracking() || !this.focused() || !isTrackedUri(doc.uri)) return;
    const d = emptyDelta();
    d.saves = 1;
    this.record(doc, d);
    if (vscode.window.activeTextEditor?.document === doc) {
      this.lastWriteAt = this.now();
      this.heartbeat({ uri: doc.uri, document: doc }, { isSave: true });
    }
  }

  private onEditorSignal(editor: vscode.TextEditor): void {
    if (editor !== vscode.window.activeTextEditor) return;
    if (!this.tracking() || !this.focused() || !isTrackedUri(editor.document.uri)) return;
    this._lastInputAt = this.now();
    this.heartbeat({ uri: editor.document.uri, document: editor.document });
  }

  private onWindowState(state: vscode.WindowState): void {
    if (state.focused || !this.tracking()) return;
    // Leaving the window: close out the current stretch of work so it is credited
    // up to this moment, and ship any pending edit counters.
    if (this.now() - this._lastInputAt < WRITE_WINDOW_MS) this.touchActive({ force: true });
    this.flushAll();
  }

  private touchActive(opts: { force?: boolean } = {}): void {
    if (!this.tracking()) return;
    const doc = vscode.window.activeTextEditor?.document;
    if (doc && isTrackedUri(doc.uri)) this.heartbeat({ uri: doc.uri, document: doc }, opts);
  }

  private passiveTick(): void {
    if (!this.tracking() || !this.focused()) return;
    const now = this.now();
    if (now - this._lastInputAt > PASSIVE_MAX_IDLE_MS) return;
    if (this.debugSessions === 0 && !this.isBuilding(now) && this.runningCommands === 0) return;
    const doc = vscode.window.activeTextEditor?.document;
    if (doc && isTrackedUri(doc.uri)) this.heartbeat({ uri: doc.uri, document: doc });
    else if (this.runningCommands > 0)
      this.heartbeat({ uri: this.lastTerminalCwd, terminal: true });
  }

  // ---- heartbeat construction ----------------------------------------------------

  private record(doc: vscode.TextDocument, delta: EditDelta): void {
    if (isEmptyDelta(delta)) return;
    const key = doc.uri.toString();
    const p = this.pending.get(key) ?? {
      uri: doc.uri,
      languageId: doc.languageId,
      delta: emptyDelta(),
    };
    addDelta(p.delta, delta);
    this.pending.set(key, p);
  }

  private isBuilding(now: number): boolean {
    for (const t of this.tasks.values()) {
      if (!t.background && now - t.startedAt < BUILDING_WINDOW_MS) return true;
    }
    return false;
  }

  private category(target: Target, now: number): Category {
    if (target.terminal) return "terminal";
    if (this.debugSessions > 0) return "debugging";
    if (this.isBuilding(now)) return "building";
    if (
      vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputTextDiff
    ) {
      return "reviewing";
    }
    if (target.uri?.scheme === "vscode-notebook-cell") return "notebook";
    return now - this.lastWriteAt < WRITE_WINDOW_MS ? "coding" : "reading";
  }

  private heartbeat(target: Target, opts: { isSave?: boolean; force?: boolean } = {}): void {
    const now = this.now();
    const key = target.terminal
      ? `terminal:${target.uri?.toString() ?? ""}`
      : target.uri?.toString();
    if (!key) return;
    const category = this.category(target, now);
    if (!opts.force && !this.gate.shouldSend(key, category, now, opts)) return;

    // Switching files: ship the previous file's pending counters with its own heartbeat.
    const previous = this.gate.lastEntity;
    const items: Item[] = [];
    if (previous && previous !== key) {
      const hb = this.buildFromPending(previous, now);
      if (hb) items.push(hb);
    }
    const hb = this.build(key, target, category, now);
    if (hb) items.push(hb);
    this.gate.markSent(key, category, now);
    if (items.length > 0) this.deps.emit(items);
  }

  private buildFromPending(key: string, now: number): Heartbeat | undefined {
    const p = this.pending.get(key);
    if (!p || isEmptyDelta(p.delta)) return undefined;
    const category: Category = p.uri.scheme === "vscode-notebook-cell" ? "notebook" : "coding";
    return this.build(key, { uri: p.uri, languageId: p.languageId }, category, now);
  }

  private build(
    key: string,
    target: Target,
    category: Category,
    now: number,
  ): Heartbeat | undefined {
    const { resolver } = this.deps;
    const project = target.uri ? resolver.resolve(target.uri) : undefined;
    const pending = this.pending.get(key);
    this.pending.delete(key);
    if (resolver.isExcluded(target.document, project)) return undefined;
    const delta = pending?.delta ?? emptyDelta();
    const language = target.terminal
      ? null
      : (target.document?.languageId ?? pending?.languageId ?? target.languageId);
    return {
      type: "heartbeat",
      id: uuidv7(now),
      time: new Date(now).toISOString(),
      project: project?.name ?? null,
      project_key: project?.key ?? null,
      entity: target.terminal || !target.uri ? null : resolver.entity(target.uri, project),
      language: language ? language.slice(0, 64) : null,
      category,
      is_write:
        delta.chars_typed +
          delta.chars_pasted +
          delta.chars_bulk +
          delta.chars_deleted +
          delta.saves >
        0,
      branch: resolver.branch(project),
      ...delta,
    };
  }

  /** Emits heartbeats for every file with unsent edit counters (blur, shutdown). */
  flushAll(): void {
    const now = this.now();
    const items: Item[] = [];
    for (const key of [...this.pending.keys()]) {
      const hb = this.buildFromPending(key, now);
      if (hb) items.push(hb);
    }
    if (items.length > 0) this.deps.emit(items);
  }

  dispose(): void {
    clearInterval(this.timer);
    for (const t of this.tentative.values()) clearTimeout(t.timer);
    for (const s of this.subs) s.dispose();
  }
}
