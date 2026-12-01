import * as vscode from "vscode";

const SECRET_KEY = "codeTracker.apiToken";
export const TOKEN_PATTERN = /^vst_[A-Za-z0-9_-]{20,100}$/;

/** The API token lives in the OS keychain via SecretStorage, shared by all windows. */
export class TokenStore {
  constructor(private readonly secrets: vscode.SecretStorage) {}

  get(): Promise<string | undefined> {
    return Promise.resolve(this.secrets.get(SECRET_KEY));
  }

  async set(token: string): Promise<void> {
    await this.secrets.store(SECRET_KEY, token);
  }

  async clear(): Promise<void> {
    await this.secrets.delete(SECRET_KEY);
  }

  onDidChange(listener: () => void): vscode.Disposable {
    return this.secrets.onDidChange((e) => {
      if (e.key === SECRET_KEY) listener();
    });
  }
}

export async function promptForToken(store: TokenStore): Promise<boolean> {
  const value = await vscode.window.showInputBox({
    title: "SBK CodeTracker: connect this editor",
    prompt: "Paste an API token from your dashboard (Settings → API tokens).",
    placeHolder: "vst_…",
    password: true,
    ignoreFocusOut: true,
    validateInput: (v) =>
      TOKEN_PATTERN.test(v.trim()) ? null : "Tokens look like vst_ followed by 43 characters.",
  });
  if (!value) return false;
  await store.set(value.trim());
  return true;
}
