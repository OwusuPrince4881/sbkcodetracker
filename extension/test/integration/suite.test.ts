import * as assert from "node:assert/strict";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as vscode from "vscode";
import type { TestApi } from "../../src/extension";

interface Received {
  auth: string | undefined;
  body: { device: { editor: string }; items: Record<string, unknown>[] };
}

const TOKEN_A = `vst_${"a".repeat(43)}`;
const TOKEN_B = `vst_${"b".repeat(43)}`;

describe("SBK CodeTracker in a real editor", () => {
  let server: http.Server;
  let status = 200;
  const received: Received[] = [];
  let api: TestApi;

  before(async () => {
    server = http.createServer((req, res) => {
      let data = "";
      req.on("data", (chunk) => (data += chunk));
      req.on("end", () => {
        received.push({ auth: req.headers.authorization, body: JSON.parse(data) });
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            status === 200
              ? {
                  accepted: 1,
                  duplicates: 0,
                  rejected: [],
                  clock_shift_ms: 0,
                  today: { date: "2026-11-30", timezone: "UTC", seconds: 42, goal_seconds: 7200 },
                }
              : { error: "invalid_token" },
          ),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    await vscode.workspace
      .getConfiguration("codeTracker")
      .update("apiUrl", `http://127.0.0.1:${port}/ingest`, vscode.ConfigurationTarget.Global);

    const ext = (vscode.extensions.all.find((e) => e.packageJSON.name === "sbk-codetracker") as
      | vscode.Extension<TestApi>
      | undefined);
    assert.ok(ext, "extension is installed in the test host");
    const exported = await ext.activate();
    assert.ok(exported, "test API is exported in Test mode");
    api = exported;
    await api.setToken(TOKEN_A);
  });

  after(async () => {
    server.close();
    await vscode.workspace
      .getConfiguration("codeTracker")
      .update("apiUrl", undefined, vscode.ConfigurationTarget.Global);
  });

  it("turns typing and saving into heartbeats with edit counters", async () => {
    const folder = vscode.workspace.workspaceFolders![0]!.uri;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, "sample.ts"));
    const editor = await vscode.window.showTextDocument(doc);
    const typed = "const y = 2;";
    for (const ch of typed) {
      await editor.edit((e) => e.insert(editor.selection.active, ch));
    }
    await doc.save();

    const state = await api.flushNow();
    assert.equal(
      state.status,
      "synced",
      `mock server received ${received.length} request(s); state=${JSON.stringify(state)}`,
    );
    assert.equal(state.today?.seconds, 42);

    // Filter to this run's workspace: items left over from earlier runs in the
    // persistent test profile are (correctly) recovered and delivered too.
    const project = vscode.workspace.workspaceFolders![0]!.name;
    const heartbeats = received
      .flatMap((r) => r.body.items)
      .filter((i) => i.type === "heartbeat" && i.entity === "sample.ts" && i.project === project);
    assert.ok(heartbeats.length >= 1, "at least one heartbeat for sample.ts");
    const sum = (k: string) => heartbeats.reduce((s, h) => s + Number(h[k]), 0);
    assert.equal(sum("chars_typed"), typed.length);
    assert.equal(sum("saves"), 1);
    assert.equal(heartbeats[0]!.language, "typescript");
    // Opening the file is "reading"; the first keystroke switches to "coding".
    assert.equal(heartbeats[0]!.category, "reading");
    assert.ok(
      heartbeats.filter((h) => Number(h.chars_typed) > 0).every((h) => h.category === "coding"),
    );
    assert.ok(project.startsWith("code-tracker-ws-"));
    assert.equal(received[0]!.auth, `Bearer ${TOKEN_A}`);
    assert.ok(received[0]!.body.device.editor.length > 0);
  });

  it("keeps data when the token is rejected and delivers it after a new token", async () => {
    status = 401;
    const editor = vscode.window.activeTextEditor!;
    await editor.edit((e) => e.insert(editor.selection.active, "z"));
    const rejected = await api.flushNow();
    assert.equal(rejected.status, "auth_error");
    assert.ok(rejected.queued >= 1, "the edit is still queued locally");

    status = 200;
    await api.setToken(TOKEN_B);
    const delivered = await api.flushNow();
    assert.equal(delivered.status, "synced");
    assert.equal(delivered.queued, 0);
    assert.equal(received.at(-1)!.auth, `Bearer ${TOKEN_B}`);
  });

  it("does not count a reload from disk (e.g. git checkout) as typing", async () => {
    const editor = vscode.window.activeTextEditor!;
    await editor.document.save();
    await api.flushNow();
    const before = received.length;

    const external = "// rewritten on disk by another tool\n".repeat(20);
    await vscode.workspace.fs.writeFile(editor.document.uri, Buffer.from(external));
    for (let i = 0; i < 50 && editor.document.getText() !== external; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(editor.document.getText(), external, "editor reloaded the file");
    await new Promise((r) => setTimeout(r, 3_500)); // past the tentative-edit window
    await api.flushNow();

    const counted = received
      .slice(before)
      .flatMap((r) => r.body.items)
      .filter((i) => i.type === "heartbeat")
      .reduce(
        (s, h) => s + Number(h.chars_typed) + Number(h.chars_bulk) + Number(h.chars_pasted),
        0,
      );
    assert.equal(counted, 0);
  });
});
