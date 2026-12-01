import { Link } from "react-router";
import { Logo } from "../components/Layout";

const COLLECTED = [
  "Heartbeats: a timestamp, project name (or a hash of it), file path relative to the project (or a hash, or nothing), language, activity category and git branch.",
  "Edit counters: characters typed, pasted and bulk-inserted, characters deleted, lines added/removed, saves, undo/redo counts.",
  "Your own commits: sha, size (files, insertions, deletions), branch, time. Commit messages only if you turn that on.",
  "Terminal commands: the program and a known subcommand (e.g. “npm test”), exit code and duration.",
  "Task runs, debug sessions, error/warning counts and file create/delete/rename counts.",
  "Device: editor name and version, OS, timezone, an anonymous machine id and (optional) hostname.",
];

const NEVER = [
  "File contents or code.",
  "Terminal command arguments, environment variables or output.",
  "Clipboard contents (they are only compared locally to tell pastes from typing).",
  "Anything from windows you are not using, or while tracking is paused.",
];

export function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <Link to="/">
        <Logo />
      </Link>
      <h1 className="mt-10 text-2xl font-semibold tracking-tight text-ink">Privacy</h1>
      <p className="mt-3 text-sm text-ink-2">
        SBK CodeTracker exists to show <em>you</em> your own activity. Your data is only readable by
        your account (enforced by row-level security in the database), is never sold or shared, and
        can be exported or deleted at any time from Settings.
      </p>
      <h2 className="mt-8 text-sm font-semibold text-ink">What the extension sends</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
        {COLLECTED.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <h2 className="mt-8 text-sm font-semibold text-ink">What it never sends</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
        {NEVER.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <h2 className="mt-8 text-sm font-semibold text-ink">Your controls</h2>
      <p className="mt-2 text-sm text-ink-2">
        In your editor settings (<code>codeTracker.*</code>) you can hash or omit file paths and
        project names, hide branch names and hostname, exclude files and projects, and switch off
        any individual tracker. You can pause tracking from the status bar. Tokens can be revoked
        per device, and you can point the extension at your own backend.
      </p>
    </div>
  );
}
