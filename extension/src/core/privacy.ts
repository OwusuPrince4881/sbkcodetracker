import { createHash } from "node:crypto";
import * as path from "node:path";

export type FilePathMode = "relative" | "hashed" | "off";
export type ProjectNameMode = "name" | "hashed";

export const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Applies the file-path privacy setting to a project-relative path. */
export function transformEntity(relPath: string | null, mode: FilePathMode): string | null {
  if (relPath === null || mode === "off") return null;
  const p = relPath.replace(/\\/g, "/");
  if (mode === "hashed") return `${sha256(p).slice(0, 16)}${path.posix.extname(p).slice(0, 16)}`;
  return p.length > 1024 ? p.slice(p.length - 1024) : p;
}

export function transformProject(name: string | null, mode: ProjectNameMode): string | null {
  if (name === null) return null;
  return mode === "hashed" ? `project-${sha256(name).slice(0, 10)}` : name.slice(0, 200);
}

/**
 * Normalizes a git remote URL so the same repository maps to the same key on
 * every machine: `git@github.com:Owner/Repo.git`, `https://user@github.com/Owner/Repo`
 * and `ssh://git@github.com:22/Owner/Repo.git` all become `github.com/Owner/Repo`.
 * Credentials and ports are dropped. Returns null for local-path remotes.
 */
export function normalizeRemote(url: string): string | null {
  const u = url.trim();
  let hostAndPath: string;
  const scp = /^[\w.-]+@([\w.-]+):(?!\/)(.+)$/.exec(u);
  if (scp) {
    hostAndPath = `${scp[1]}/${scp[2]}`;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      return null;
    }
    if (!parsed.hostname || parsed.protocol === "file:") return null;
    hostAndPath = `${parsed.hostname}${parsed.pathname}`;
  }
  hostAndPath = hostAndPath.replace(/\.git$/i, "").replace(/\/+$/, "");
  const slash = hostAndPath.indexOf("/");
  if (slash <= 0 || slash === hostAndPath.length - 1) return null;
  return hostAndPath.slice(0, slash).toLowerCase() + hostAndPath.slice(slash);
}

/** Stable, non-reversible project identity: git remote when available, else folder name. */
export function projectKey(remoteUrl: string | undefined, folderName: string): string {
  const remote = remoteUrl ? normalizeRemote(remoteUrl) : null;
  return remote
    ? `git:${sha256(remote).slice(0, 32)}`
    : `dir:${sha256(folderName.toLowerCase()).slice(0, 32)}`;
}

const SUBCOMMAND_TOOLS = new Set([
  "git",
  "npm",
  "pnpm",
  "yarn",
  "bun",
  "npx",
  "pnpx",
  "bunx",
  "deno",
  "cargo",
  "go",
  "docker",
  "kubectl",
  "dotnet",
  "pip",
  "pip3",
  "uv",
  "poetry",
  "make",
  "gradle",
  "mvn",
  "flutter",
  "dart",
  "supabase",
  "terraform",
  "composer",
  "rails",
  "mix",
  "swift",
  "gh",
  "vercel",
  "firebase",
]);
const WRAPPERS = new Set(["sudo", "time", "nohup", "env", "command", "exec", "&", "."]);
const WORD = /^[a-z][a-z0-9:_-]{0,30}$/;

/**
 * Reduces a terminal command line to a non-sensitive name: the program plus a
 * known subcommand (`npm run build`, `git push`). Arguments, paths, URLs and
 * env assignments are never kept. Returns null if nothing safe remains.
 */
export function commandName(commandLine: string): string | null {
  const tokens = commandLine.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i]!)) i++;
  while (i < tokens.length && WRAPPERS.has(tokens[i]!)) i++;
  const first = tokens[i];
  if (!first) return null;
  const program = first
    .replace(/^["'&]+|["']+$/g, "")
    .split(/[\\/]/)
    .pop()!
    .replace(/\.(exe|cmd|bat|ps1|sh)$/i, "")
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9._+-]{0,40}$/.test(program)) return null;
  let name = program;
  const sub = tokens[i + 1];
  if (SUBCOMMAND_TOOLS.has(program) && sub && WORD.test(sub)) {
    name += ` ${sub}`;
    const third = tokens[i + 2];
    if ((sub === "run" || sub === "exec" || sub === "x") && third && WORD.test(third))
      name += ` ${third}`;
  }
  return name;
}
