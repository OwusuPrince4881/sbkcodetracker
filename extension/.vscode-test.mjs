// Integration tests run inside a real VS Code instance (downloaded by
// @vscode/test-electron into .vscode-test/, separate from your own install).
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { defineConfig } from "@vscode/test-cli";

// A throwaway workspace outside any git repository.
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "code-tracker-ws-"));
fs.writeFileSync(path.join(workspace, "sample.ts"), "export const x = 1;\n");

export default defineConfig({
  files: "out/test/suite.test.js",
  workspaceFolder: workspace,
  launchArgs: ["--disable-extensions", "--skip-welcome", "--skip-release-notes"],
  mocha: { ui: "bdd", timeout: 60_000 },
});
