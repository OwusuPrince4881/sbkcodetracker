import { describe, expect, it } from "vitest";
import {
  commandName,
  normalizeRemote,
  projectKey,
  transformEntity,
  transformProject,
} from "../../src/core/privacy";

describe("normalizeRemote", () => {
  it.each([
    ["git@github.com:Owner/Repo.git", "github.com/Owner/Repo"],
    ["https://github.com/Owner/Repo", "github.com/Owner/Repo"],
    ["https://user:secret@GitHub.com/Owner/Repo.git", "github.com/Owner/Repo"],
    ["ssh://git@github.com:22/Owner/Repo.git", "github.com/Owner/Repo"],
    ["https://dev.azure.com/org/project/_git/repo/", "dev.azure.com/org/project/_git/repo"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeRemote(input)).toBe(expected);
  });

  it("rejects local-path remotes", () => {
    expect(normalizeRemote("/home/me/repos/thing")).toBeNull();
    expect(normalizeRemote("file:///C:/repos/thing")).toBeNull();
  });
});

describe("projectKey", () => {
  it("maps every spelling of the same remote to one key, without leaking the URL", () => {
    const a = projectKey("git@github.com:Owner/Repo.git", "folder-a");
    const b = projectKey("https://github.com/Owner/Repo", "folder-b");
    expect(a).toBe(b);
    expect(a).toMatch(/^git:[0-9a-f]{32}$/);
  });

  it("falls back to a case-insensitive folder key", () => {
    expect(projectKey(undefined, "MyApp")).toBe(projectKey(undefined, "myapp"));
    expect(projectKey(undefined, "MyApp")).toMatch(/^dir:/);
  });
});

describe("transformEntity / transformProject", () => {
  it("normalizes separators in relative mode", () => {
    expect(transformEntity("src\\app\\main.ts", "relative")).toBe("src/app/main.ts");
  });
  it("hashes but keeps the extension in hashed mode", () => {
    const h = transformEntity("src/secret-plan.md", "hashed");
    expect(h).toMatch(/^[0-9a-f]{16}\.md$/);
    expect(h).not.toContain("secret");
  });
  it("sends nothing in off mode", () => {
    expect(transformEntity("a.ts", "off")).toBeNull();
  });
  it("hashes project names on request", () => {
    expect(transformProject("client-acme", "hashed")).toMatch(/^project-[0-9a-f]{10}$/);
    expect(transformProject("client-acme", "name")).toBe("client-acme");
  });
});

describe("commandName", () => {
  it.each([
    ["npm run build -- --watch", "npm run build"],
    ["git push origin main", "git push"],
    ["API_KEY=sk_live_123 node server.js --port 3000", "node"],
    ["sudo docker compose up -d", "docker compose"],
    ["C:\\tools\\python.exe -m pytest tests/", "python"],
    ["./scripts/deploy.sh production", "deploy"],
    ["curl -H 'Authorization: Bearer abc' https://example.com", "curl"],
    ["pnpm exec vitest run", "pnpm exec vitest"],
  ])("%s -> %s", (input, expected) => {
    expect(commandName(input)).toBe(expected);
  });

  it("never keeps arguments that look like secrets or paths", () => {
    expect(commandName("git https://token@github.com/x")).toBe("git");
    expect(commandName("   ")).toBeNull();
  });
});
