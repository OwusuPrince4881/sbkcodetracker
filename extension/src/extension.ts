import * as path from "node:path";
import * as vscode from "vscode";
import type { Item, TrackerEvent } from "../../supabase/functions/_shared/contract";
import { DiskQueue } from "./core/diskQueue";
import { Syncer, type SyncState } from "./core/syncer";
import { uuidv7 } from "./core/uuid";
import { ActivityMonitor } from "./vscode/activity";
import { readConfig, SECTION, type TrackerConfig } from "./vscode/config";
import { buildDevice } from "./vscode/device";
import { getGitApi, GitTracker } from "./vscode/git";
import { ProjectResolver } from "./vscode/project";
import { StatusBar } from "./vscode/statusBar";
import { promptForToken, TokenStore } from "./vscode/token";
import { registerTrackers } from "./vscode/trackers";

const SYNC_INTERVAL_MS = 60_000;
const FLUSH_AT_ITEMS = 100;
const PAUSE_KEY = "codeTracker.pausedUntil";
const ONBOARDED_KEY = "codeTracker.onboarded";
const FOREVER = Number.MAX_SAFE_INTEGER;

let shutdown: (() => Promise<void>) | undefined;

/** Returned from activate() only when VS Code runs the extension in Test mode. */
export interface TestApi {
  setToken(token: string): Promise<void>;
  flushNow(): Promise<SyncState>;
}

export async function activate(ctx: vscode.ExtensionContext): Promise<TestApi | undefined> {
  const testMode = ctx.extensionMode === vscode.ExtensionMode.Test;
  const log = vscode.window.createOutputChannel("SBK CodeTracker", { log: true });
  ctx.subscriptions.push(log);

  // Subscribe before the first `await`: a settings change that lands while
  // activation is still awaiting would otherwise be missed entirely.
  let config: TrackerConfig = readConfig();
  const getConfig = () => config;
  let onConfigChanged: () => void = () => {};
  ctx.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(SECTION)) return;
      config = readConfig();
      onConfigChanged();
    }),
  );

  const queue = new DiskQueue(
    path.join(ctx.globalStorageUri.fsPath, "queue"),
    vscode.env.sessionId,
  );
  await queue.init();

  const tokens = new TokenStore(ctx.secrets);
  const statusBar = new StatusBar();
  ctx.subscriptions.push(statusBar);

  // ---- pause state (persisted, so "pause 1h" survives a window reload) -------------
  let sessionPause = false;
  const pausedUntil = (): number | null => {
    if (sessionPause) return FOREVER;
    const until = ctx.globalState.get<number>(PAUSE_KEY, 0);
    return until > Date.now() ? until : null;
  };
  const isPaused = () => pausedUntil() !== null;

  let syncer: Syncer | undefined;
  const refreshStatus = () => {
    if (!syncer) return;
    statusBar.update(syncer.current, {
      enabled: config.enabled,
      visible: config.statusBar,
      pausedUntil: pausedUntil(),
    });
  };

  // ---- outbox ---------------------------------------------------------------------
  let sinceFlush = 0;
  const emit = (items: Item[]) => {
    if (items.length === 0) return;
    if (testMode)
      log.info(
        `queued: ${items.map((i) => `${i.type}${"entity" in i ? `(${i.entity})` : ""}`).join(", ")}`,
      );
    queue
      .append(items)
      .catch((e) => log.error(`failed to queue ${items.length} item(s): ${String(e)}`));
    sinceFlush += items.length;
    if (sinceFlush >= FLUSH_AT_ITEMS) {
      sinceFlush = 0;
      void syncer?.flush();
    }
  };

  syncer = new Syncer({
    queue,
    getToken: () => tokens.get(),
    getApiUrl: () => config.apiUrl,
    getDevice: () => buildDevice(ctx, config),
    fetchFn: (input, init) => fetch(input, init),
    log,
    onState: () => refreshStatus(),
    onDropped: (count) => {
      const t = new Date().toISOString();
      const dropped: TrackerEvent = {
        type: "event",
        id: uuidv7(),
        kind: "queue_dropped",
        started_at: t,
        ended_at: null,
        project: null,
        project_key: null,
        data: { count },
      };
      emit([dropped]);
    },
  });

  // ---- trackers -------------------------------------------------------------------
  const gitApi = await getGitApi(log);
  const resolver = new ProjectResolver(() => gitApi, getConfig);
  const monitor = new ActivityMonitor({
    emit,
    config: getConfig,
    resolver,
    isPaused,
    log,
    isFocused: testMode ? () => true : undefined,
  });
  ctx.subscriptions.push(
    monitor,
    ...registerTrackers({ emit, config: getConfig, resolver, monitor, isPaused }),
  );
  if (gitApi)
    ctx.subscriptions.push(
      new GitTracker(gitApi, { emit, config: getConfig, resolver, isPaused, log }),
    );

  // ---- sync loop --------------------------------------------------------------------
  const timer = setInterval(
    () => {
      sinceFlush = 0;
      void syncer?.flush();
      refreshStatus(); // also expires timed pauses
    },
    SYNC_INTERVAL_MS + Math.floor(Math.random() * 5_000),
  ); // jitter so windows don't sync in lockstep
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) });
  setTimeout(() => void syncer?.flush(true), 3_000);

  config = readConfig(); // pick up anything that changed during the awaits above
  onConfigChanged = refreshStatus;
  ctx.subscriptions.push(
    tokens.onDidChange(() => {
      syncer?.resetAuth();
      void syncer?.flush(true);
    }),
  );

  // ---- commands ------------------------------------------------------------------
  const openDashboard = (route = "") =>
    vscode.env.openExternal(vscode.Uri.parse(new URL(route, config.dashboardUrl).toString()));

  const setToken = async () => {
    if (await promptForToken(tokens)) {
      syncer?.resetAuth();
      await syncer?.flush(true);
      const s = syncer?.current;
      if (s?.status === "auth_error") {
        void vscode.window.showErrorMessage(
          "SBK CodeTracker: that token was rejected. Create a new one in the dashboard.",
        );
      } else {
        void vscode.window.showInformationMessage("SBK CodeTracker is connected. Happy coding!");
      }
    }
  };

  const pauseFor = async (ms: number | "session") => {
    if (ms === "session") sessionPause = true;
    else await ctx.globalState.update(PAUSE_KEY, ms === FOREVER ? FOREVER : Date.now() + ms);
    monitor.flushAll();
    refreshStatus();
  };
  const resume = async () => {
    sessionPause = false;
    await ctx.globalState.update(PAUSE_KEY, 0);
    refreshStatus();
  };

  const pausePick = async () => {
    const choice = await vscode.window.showQuickPick(
      [
        { label: "30 minutes", ms: 30 * 60_000 },
        { label: "1 hour", ms: 60 * 60_000 },
        { label: "4 hours", ms: 4 * 60 * 60_000 },
        { label: "Until this window is closed", ms: "session" as const },
        { label: "Until I resume", ms: FOREVER },
      ],
      { title: "Pause tracking for…" },
    );
    if (choice) await pauseFor(choice.ms);
  };

  ctx.subscriptions.push(
    vscode.commands.registerCommand("codeTracker.setApiToken", setToken),
    vscode.commands.registerCommand("codeTracker.signOut", async () => {
      await tokens.clear();
      refreshStatus();
      void vscode.window.showInformationMessage(
        "SBK CodeTracker token removed. Activity is kept locally until you connect again.",
      );
    }),
    vscode.commands.registerCommand("codeTracker.openDashboard", () => openDashboard()),
    vscode.commands.registerCommand("codeTracker.syncNow", async () => {
      syncer?.resetAuth();
      await syncer?.flush(true);
    }),
    vscode.commands.registerCommand("codeTracker.pause", pausePick),
    vscode.commands.registerCommand("codeTracker.resume", resume),
    vscode.commands.registerCommand("codeTracker.showLog", () => log.show()),
    vscode.commands.registerCommand("codeTracker.menu", async () => {
      const paused = isPaused();
      const s = syncer?.current;
      const items: (vscode.QuickPickItem & { run: () => unknown })[] = [
        { label: "$(graph) Open dashboard", run: () => openDashboard() },
        {
          label: "$(sync) Sync now",
          description: s ? `${s.queued} queued` : undefined,
          run: () => vscode.commands.executeCommand("codeTracker.syncNow"),
        },
        paused
          ? { label: "$(play) Resume tracking", run: resume }
          : { label: "$(debug-pause) Pause tracking…", run: pausePick },
        { label: "$(key) Set API token…", run: setToken },
        { label: "$(output) Show log", run: () => log.show() },
        {
          label: "$(gear) Settings",
          run: () =>
            vscode.commands.executeCommand(
              "workbench.action.openSettings",
              `@ext:${ctx.extension.id}`,
            ),
        },
      ];
      const pick = await vscode.window.showQuickPick(items, { title: "SBK CodeTracker" });
      await pick?.run();
    }),
  );

  // ---- first run ------------------------------------------------------------------
  refreshStatus();
  if (!(await tokens.get()) && !ctx.globalState.get<boolean>(ONBOARDED_KEY)) {
    await ctx.globalState.update(ONBOARDED_KEY, true);
    void vscode.window
      .showInformationMessage(
        "SBK CodeTracker is recording your coding activity locally. Connect it to your dashboard to see your stats.",
        "Get a token",
        "Paste token",
      )
      .then(async (choice) => {
        if (choice === "Get a token") await openDashboard("/app/settings");
        if (choice === "Paste token") await setToken();
      });
  }

  log.info(
    `SBK CodeTracker ${ctx.extension.packageJSON.version} active in ${vscode.env.appName} ${vscode.version}`,
  );

  shutdown = async () => {
    monitor.flushAll();
    // Best effort: a short final upload. Anything left stays in the queue and is
    // picked up by the next window that starts.
    await Promise.race([syncer?.flush(true), new Promise((r) => setTimeout(r, 2_500))]);
    await queue.retire();
  };

  if (!testMode) return undefined;
  return {
    setToken: async (token) => {
      await tokens.set(token);
      syncer?.resetAuth();
    },
    flushNow: async () => {
      monitor.flushAll();
      await queue.append([]); // wait for pending appends
      await syncer!.flush(true);
      return syncer!.current;
    },
  };
}

export async function deactivate(): Promise<void> {
  await shutdown?.();
}
