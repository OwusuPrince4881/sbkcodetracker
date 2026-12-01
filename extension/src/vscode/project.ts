import * as path from "node:path";
import * as vscode from "vscode";
import { projectKey, transformEntity, transformProject } from "../core/privacy";
import type { GitAPI, Repository } from "../types/git";
import type { TrackerConfig } from "./config";

export interface ProjectInfo {
  /** Display name after privacy transform. */
  name: string | null;
  /** Raw folder name, used for exclusion checks only (never sent). */
  rawName: string;
  key: string;
  root: vscode.Uri;
  repo: Repository | undefined;
}

/** URI schemes that represent real user documents. */
const TRACKED_SCHEMES = new Set([
  "file",
  "vscode-remote",
  "untitled",
  "vscode-notebook-cell",
  "vscode-vfs",
  "vsls",
]);

export function isTrackedUri(uri: vscode.Uri): boolean {
  return TRACKED_SCHEMES.has(uri.scheme);
}

export class ProjectResolver {
  constructor(
    private readonly git: () => GitAPI | undefined,
    private readonly config: () => TrackerConfig,
  ) {}

  resolve(uri: vscode.Uri): ProjectInfo | undefined {
    if (uri.scheme === "untitled") return undefined;
    const fileUri =
      uri.scheme === "vscode-notebook-cell" ? uri.with({ scheme: "file", fragment: "" }) : uri;
    const repo = this.git()?.getRepository(fileUri) ?? undefined;
    const folder = vscode.workspace.getWorkspaceFolder(fileUri);
    const root = repo?.rootUri ?? folder?.uri;
    if (!root) return undefined;
    const rawName = path.basename(root.fsPath) || folder?.name || "unknown";
    const remote = repo?.state.remotes.find((r) => r.name === "origin") ?? repo?.state.remotes[0];
    return {
      name: transformProject(rawName, this.config().projectNames),
      rawName,
      key: projectKey(remote?.fetchUrl ?? remote?.pushUrl, rawName),
      root,
      repo,
    };
  }

  /** Project-relative file path after the privacy transform. */
  entity(uri: vscode.Uri, project: ProjectInfo | undefined): string | null {
    if (uri.scheme === "untitled") return null;
    const fsPath =
      uri.scheme === "vscode-notebook-cell" ? uri.with({ fragment: "" }).fsPath : uri.fsPath;
    const rel = project ? path.relative(project.root.fsPath, fsPath) : path.basename(fsPath);
    return transformEntity(rel || path.basename(fsPath), this.config().filePaths);
  }

  branch(project: ProjectInfo | undefined): string | null {
    if (!project?.repo || !this.config().branchNames) return null;
    return project.repo.state.HEAD?.name?.slice(0, 255) ?? null;
  }

  isExcluded(document: vscode.TextDocument | undefined, project: ProjectInfo | undefined): boolean {
    const cfg = this.config();
    if (project && cfg.excludeProjects.includes(project.rawName.toLowerCase())) return true;
    if (!document) return false;
    return cfg.exclude.some((pattern) => vscode.languages.match({ pattern }, document) > 0);
  }
}
