import * as os from "node:os";
import * as vscode from "vscode";
import type { Device } from "../../../supabase/functions/_shared/contract";
import { uuidv7 } from "../core/uuid";
import type { TrackerConfig } from "./config";

const MACHINE_KEY = "codeTracker.machineId";

/** Describes this editor installation. Values are truncated to the contract's limits. */
export function buildDevice(ctx: vscode.ExtensionContext, cfg: TrackerConfig): Device {
  let machineId = vscode.env.machineId;
  if (!machineId || machineId === "someValue.machineId") {
    machineId = ctx.globalState.get<string>(MACHINE_KEY) ?? uuidv7();
    void ctx.globalState.update(MACHINE_KEY, machineId);
  }
  let timezone = "UTC";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    /* keep UTC */
  }
  return {
    machine_id: machineId.slice(0, 128),
    editor: (vscode.env.appName || "unknown").slice(0, 64),
    name: cfg.deviceName ? os.hostname().slice(0, 128) || null : null,
    editor_version: vscode.version.slice(0, 32),
    extension_version: String(ctx.extension.packageJSON.version ?? "0.0.0").slice(0, 32),
    os: `${process.platform}-${process.arch}`.slice(0, 64),
    timezone: timezone.slice(0, 64),
  };
}
