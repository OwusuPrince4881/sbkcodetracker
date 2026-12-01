import * as vscode from "vscode";
import type { FilePathMode, ProjectNameMode } from "../core/privacy";
import { DEFAULT_API_URL, DEFAULT_DASHBOARD_URL } from "../defaults";

export const SECTION = "codeTracker";

export interface TrackerConfig {
  enabled: boolean;
  apiUrl: string;
  dashboardUrl: string;
  filePaths: FilePathMode;
  projectNames: ProjectNameMode;
  branchNames: boolean;
  deviceName: boolean;
  gitEnabled: boolean;
  commitMessages: boolean;
  terminalEnabled: boolean;
  tasksEnabled: boolean;
  debugEnabled: boolean;
  diagnosticsEnabled: boolean;
  exclude: string[];
  excludeProjects: string[];
  statusBar: boolean;
}

/** Only HTTPS endpoints (or plain HTTP on localhost for development) may receive the token. */
export function safeUrl(value: string, fallback: string): string {
  const v = value.trim();
  if (!v) return fallback;
  try {
    const u = new URL(v);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol === "https:" || (u.protocol === "http:" && local)) return u.toString();
  } catch {
    /* fall through */
  }
  return fallback;
}

export function readConfig(): TrackerConfig {
  const c = vscode.workspace.getConfiguration(SECTION);
  const pick = <T extends string>(key: string, allowed: readonly T[], def: T): T => {
    const v = c.get<string>(key, def);
    return (allowed as readonly string[]).includes(v) ? (v as T) : def;
  };
  return {
    enabled: c.get<boolean>("enabled", true),
    apiUrl: safeUrl(c.get<string>("apiUrl", ""), DEFAULT_API_URL),
    dashboardUrl: safeUrl(c.get<string>("dashboardUrl", ""), DEFAULT_DASHBOARD_URL),
    filePaths: pick("privacy.filePaths", ["relative", "hashed", "off"] as const, "relative"),
    projectNames: pick("privacy.projectNames", ["name", "hashed"] as const, "name"),
    branchNames: c.get<boolean>("privacy.branchNames", true),
    deviceName: c.get<boolean>("privacy.deviceName", true),
    gitEnabled: c.get<boolean>("git.enabled", true),
    commitMessages: c.get<boolean>("git.commitMessages", false),
    terminalEnabled: c.get<boolean>("terminal.enabled", true),
    tasksEnabled: c.get<boolean>("tasks.enabled", true),
    debugEnabled: c.get<boolean>("debug.enabled", true),
    diagnosticsEnabled: c.get<boolean>("diagnostics.enabled", true),
    exclude: c.get<string[]>("exclude", ["**/node_modules/**", "**/.git/**"]),
    excludeProjects: c.get<string[]>("excludeProjects", []).map((p) => p.toLowerCase()),
    statusBar: c.get<boolean>("statusBar.enabled", true),
  };
}
