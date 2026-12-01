import * as vscode from "vscode";
import { formatDuration } from "../core/format";
import type { SyncState } from "../core/syncer";

export class StatusBar implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(
    "codeTracker.status",
    vscode.StatusBarAlignment.Right,
    100,
  );

  constructor() {
    this.item.name = "SBK CodeTracker";
    this.item.command = "codeTracker.menu";
  }

  update(
    state: SyncState,
    opts: { enabled: boolean; visible: boolean; pausedUntil: number | null },
  ): void {
    if (!opts.visible) {
      this.item.hide();
      return;
    }
    const today = state.today;
    const pct =
      today && today.goal_seconds > 0
        ? Math.min(999, Math.round((today.seconds / today.goal_seconds) * 100))
        : null;
    const time = today ? formatDuration(today.seconds) : "—";
    this.item.backgroundColor = undefined;

    if (!opts.enabled) {
      this.item.text = "$(circle-slash) Tracking off";
    } else if (opts.pausedUntil !== null) {
      this.item.text = "$(debug-pause) Paused";
    } else if (state.status === "no_token") {
      this.item.text = "$(pulse) Connect SBK CodeTracker";
    } else if (state.status === "auth_error") {
      this.item.text = "$(warning) SBK CodeTracker: token rejected";
      this.item.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
    } else {
      const offline =
        state.status === "offline" || state.status === "error" ? " $(cloud-offline)" : "";
      this.item.text = `$(pulse) ${time}${pct !== null ? ` · ${pct}%` : ""}${offline}`;
    }

    const md = new vscode.MarkdownString(undefined, true);
    md.appendMarkdown(`**SBK CodeTracker**\n\n`);
    if (today) {
      md.appendMarkdown(`Today: **${time}**`);
      if (today.goal_seconds > 0)
        md.appendMarkdown(` of ${formatDuration(today.goal_seconds)} goal (${pct}%)`);
      md.appendMarkdown(`\n\n`);
    }
    md.appendMarkdown(`Sync: ${describe(state)}\n\n`);
    if (state.queued > 0) md.appendMarkdown(`Queued locally: ${state.queued} item(s)\n\n`);
    if (opts.pausedUntil !== null) {
      md.appendMarkdown(
        opts.pausedUntil === Number.MAX_SAFE_INTEGER
          ? `Paused until resumed\n\n`
          : `Paused until ${new Date(opts.pausedUntil).toLocaleTimeString()}\n\n`,
      );
    }
    md.appendMarkdown(`_Click for options_`);
    this.item.tooltip = md;
    this.item.show();
  }

  dispose(): void {
    this.item.dispose();
  }
}

function describe(state: SyncState): string {
  switch (state.status) {
    case "synced":
      return state.lastSuccessAt
        ? `up to date (${new Date(state.lastSuccessAt).toLocaleTimeString()})`
        : "up to date";
    case "syncing":
      return "uploading…";
    case "offline":
      return `offline — will retry${state.nextRetryAt ? ` at ${new Date(state.nextRetryAt).toLocaleTimeString()}` : ""}; nothing is lost`;
    case "error":
      return `server error (${state.message ?? "unknown"}) — will retry; nothing is lost`;
    case "auth_error":
      return "the API token was rejected — set a new one";
    case "no_token":
      return "not connected — set an API token (activity is kept locally until then)";
    default:
      return "starting…";
  }
}
