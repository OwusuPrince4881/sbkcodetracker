import { describe, expect, it } from "vitest";
import { parseGitLog } from "../../src/core/gitLog";

const RS = "\x1e";
const US = "\x1f";

describe("parseGitLog", () => {
  it("parses commits with and without shortstat lines", () => {
    const out =
      `${RS}aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa${US}2026-11-29T10:00:00+01:00${US}2026-11-29T10:00:05+01:00${US}Me@Example.com${US}Add feature: x\n\n` +
      ` 3 files changed, 10 insertions(+), 2 deletions(-)\n` +
      `${RS}bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb${US}2026-11-29T09:00:00Z${US}2026-11-29T09:00:00Z${US}other@example.com${US}Docs only\n\n` +
      ` 1 file changed, 1 insertion(+)\n` +
      `${RS}cccccccccccccccccccccccccccccccccccccccc${US}2026-11-29T08:00:00Z${US}2026-11-29T08:00:00Z${US}me@example.com${US}Empty merge\n`;
    const commits = parseGitLog(out);
    expect(commits).toHaveLength(3);
    expect(commits[0]).toMatchObject({
      sha: "a".repeat(40),
      email: "me@example.com",
      subject: "Add feature: x",
      files: 3,
      insertions: 10,
      deletions: 2,
    });
    expect(commits[1]).toMatchObject({ files: 1, insertions: 1, deletions: 0 });
    expect(commits[2]).toMatchObject({ files: 0, insertions: 0, deletions: 0 });
  });

  it("ignores garbage", () => {
    expect(parseGitLog("fatal: bad revision\n")).toEqual([]);
  });
});
