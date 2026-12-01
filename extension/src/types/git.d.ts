// Minimal subset of the built-in `vscode.git` extension API (version 1) that
// this extension uses. See extensions/git/src/api/git.d.ts in microsoft/vscode.
import type { Event, Uri } from "vscode";

export interface GitExtension {
  readonly enabled: boolean;
  getAPI(version: 1): GitAPI;
}

export interface GitAPI {
  readonly state: "uninitialized" | "initialized";
  readonly onDidChangeState: Event<"uninitialized" | "initialized">;
  readonly git: { readonly path: string };
  readonly repositories: Repository[];
  readonly onDidOpenRepository: Event<Repository>;
  readonly onDidCloseRepository: Event<Repository>;
  getRepository(uri: Uri): Repository | null;
}

export interface Repository {
  readonly rootUri: Uri;
  readonly state: RepositoryState;
  getConfig(key: string): Promise<string>;
}

export interface RepositoryState {
  readonly HEAD: { readonly name?: string; readonly commit?: string } | undefined;
  readonly remotes: readonly {
    readonly name: string;
    readonly fetchUrl?: string;
    readonly pushUrl?: string;
  }[];
  readonly onDidChange: Event<void>;
}
