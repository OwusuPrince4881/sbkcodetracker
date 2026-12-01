/** `git log` format: record separator, then unit-separated fields. */
export const GIT_LOG_FORMAT = "%x1e%H%x1f%aI%x1f%cI%x1f%ae%x1f%s";

export interface ParsedCommit {
  sha: string;
  authoredAt: string;
  committedAt: string;
  email: string;
  subject: string;
  files: number;
  insertions: number;
  deletions: number;
}

/** Parses `git log --format=GIT_LOG_FORMAT --shortstat` output. */
export function parseGitLog(output: string): ParsedCommit[] {
  const commits: ParsedCommit[] = [];
  for (const chunk of output.split("\x1e")) {
    if (!chunk.trim()) continue;
    const [header = "", ...rest] = chunk.split("\n");
    const [sha = "", authoredAt = "", committedAt = "", email = "", ...subject] =
      header.split("\x1f");
    if (!/^[0-9a-f]{7,64}$/.test(sha)) continue;
    const stat = rest.join("\n");
    const num = (re: RegExp) => Number(re.exec(stat)?.[1] ?? 0);
    commits.push({
      sha,
      authoredAt,
      committedAt,
      email: email.toLowerCase(),
      subject: subject.join(" ").trim(),
      files: num(/(\d+) files? changed/),
      insertions: num(/(\d+) insertions?\(\+\)/),
      deletions: num(/(\d+) deletions?\(-\)/),
    });
  }
  return commits;
}
