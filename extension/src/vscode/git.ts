import { execFile } from "node:child_process";
import * as vscode from "vscode";
import type { Commit, Item } from "../../../supabase/functions/_shared/contract";
import { GIT_LOG_FORMAT, parseGitLog } from "../core/gitLog";
import { uuidv7 } from "../core/uuid";
import type { GitAPI, GitExtension, Repository } from "../types/git";
import type { TrackerConfig } from "./config";
import type { ProjectResolver } from "./project";

/** Only commits created recently count (filters out branch switches to old history). */
const RECENT_COMMIT_MS = 2 * 60 * 60_000;
const EMAIL_CACHE_MS = 10 * 60_000;

export async function getGitApi(log: vscode.LogOutputChannel): Promise<GitAPI | undefined> {
  try {
    const ext = vscode.extensions.getExtension<GitExtension>("vscode.git");
    if (!ext) return undefined;
    const exports = ext.isActive ? ext.exports : await ext.activate();
    return exports.enabled ? exports.getAPI(1) : undefined;
  } catch (e) {
    log.warn(`git extension unavailable: ${String(e)}`);
    return undefined;
  }
}

export interface GitTrackerDeps {
  emit(items: Item[]): void;
  config(): TrackerConfig;
  resolver: ProjectResolver;
  isPaused(): boolean;
  log: vscode.LogOutputChannel;
}

/**
 * Detects new commits by watching each repository's HEAD. Works for commits
 * made from the SCM view, the terminal or any other tool. Only the user's own
 * commits (author email = git user.email) are recorded; the server
 * de-duplicates by (project, sha).
 */
export class GitTracker implements vscode.Disposable {
  private readonly heads = new Map<string, string | undefined>();
  private readonly emails = new Map<string, { email: string | null; at: number }>();
  private readonly subs: vscode.Disposable[] = [];

  constructor(
    private readonly api: GitAPI,
    private readonly deps: GitTrackerDeps,
  ) {
    for (const repo of api.repositories) this.watch(repo);
    this.subs.push(
      api.onDidOpenRepository((repo) => this.watch(repo)),
      api.onDidCloseRepository((repo) => this.heads.delete(repo.rootUri.fsPath)),
    );
  }

  private watch(repo: Repository): void {
    const root = repo.rootUri.fsPath;
    if (this.heads.has(root)) return;
    this.heads.set(root, repo.state.HEAD?.commit);
    this.subs.push(
      repo.state.onDidChange(() => {
        this.onChange(repo).catch((e) => this.deps.log.warn(`git tracking failed: ${String(e)}`));
      }),
    );
  }

  private async onChange(repo: Repository): Promise<void> {
    const root = repo.rootUri.fsPath;
    const previous = this.heads.get(root);
    const current = repo.state.HEAD?.commit;
    if (!current || current === previous) return;
    this.heads.set(root, current);

    const cfg = this.deps.config();
    if (!previous || !cfg.enabled || !cfg.gitEnabled || this.deps.isPaused()) return;
    // Running git in an untrusted repository can execute repo-configured programs.
    if (!vscode.workspace.isTrusted) return;

    const project = this.deps.resolver.resolve(repo.rootUri);
    if (!project || this.deps.resolver.isExcluded(undefined, project)) return;

    const output = await this.git(root, [
      "log",
      "--no-color",
      `--format=${GIT_LOG_FORMAT}`,
      "--shortstat",
      "--max-count=50",
      `${previous}..${current}`,
    ]);
    const email = await this.userEmail(repo, root);
    const cutoff = Date.now() - RECENT_COMMIT_MS;
    const branch = this.deps.resolver.branch(project);

    const items: Commit[] = parseGitLog(output)
      .filter((c) => (!email || c.email === email) && Date.parse(c.committedAt) >= cutoff)
      .map((c) => ({
        type: "commit",
        id: uuidv7(),
        sha: c.sha,
        project: project.name,
        project_key: project.key,
        branch,
        authored_at: new Date(Date.parse(c.authoredAt)).toISOString(),
        files_changed: c.files,
        insertions: c.insertions,
        deletions: c.deletions,
        message: cfg.commitMessages && c.subject ? c.subject.slice(0, 500) : null,
      }));
    if (items.length > 0) {
      this.deps.emit(items);
      this.deps.log.info(`recorded ${items.length} commit(s) in ${project.rawName}`);
    }
  }

  private async userEmail(repo: Repository, root: string): Promise<string | null> {
    const cached = this.emails.get(root);
    if (cached && Date.now() - cached.at < EMAIL_CACHE_MS) return cached.email;
    const email = (await repo.getConfig("user.email").catch(() => "")).trim().toLowerCase() || null;
    this.emails.set(root, { email, at: Date.now() });
    return email;
  }

  private git(cwd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        this.api.git.path,
        args,
        {
          cwd,
          timeout: 10_000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
        },
        (error, stdout) => (error ? reject(error) : resolve(stdout)),
      );
    });
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }
}
