# SBK CodeTracker

Coding-activity tracking for VS Code-family editors: an **extension** records activity, a **Supabase** backend
stores it, and a **React dashboard** shows it.

```
extension/   VS Code extension (TypeScript, esbuild)      → batched HTTPS with a per-device token
supabase/    Postgres schema, RLS, SQL aggregation, `ingest` Edge Function
dashboard/   React + Vite + Tailwind + Recharts (Supabase Auth)
```

Hosted backend: Supabase project `kchojhxabunkbhljvwnm` (eu-central-1).

## How time is measured

The extension sends **heartbeats** while you work in the focused window: on file or activity change, at most every
2 minutes on the same file. Postgres (`private.durations`) credits each heartbeat with the gap to your *next*
heartbeat across all devices when that gap is ≤ your idle timeout (default 5 min), otherwise with nothing. This
means:

- no "session end" event is needed, so crashes lose nothing;
- overlapping windows or devices can't double-count;
- changing the idle timeout recomputes history.

Days are bucketed in the timezone set on your profile.

Reliability on the client:

- a per-window append-only disk queue, with atomic-rename claims and adoption of files left by crashed windows;
- client-generated UUIDv7 ids for idempotent inserts;
- exponential backoff with `Retry-After`;
- poison-batch isolation;
- server-side clock-skew correction.

## Develop

```bash
npm install                      # all workspaces
npm test                         # extension + dashboard unit tests
npm run test:integration -w extension   # real VS Code instance (downloads one into .vscode-test/)
npm run dev -w dashboard         # http://localhost:3000
```

Run the extension: open `extension/` in VS Code and press F5, or install `extension/sbk-codetracker-0.1.0.vsix`
(`npm run package -w extension`). In Cursor or Antigravity, install the same `.vsix` with *Extensions → … → Install from
VSIX*. For local dashboard development, set `codeTracker.dashboardUrl` to `http://localhost:3000`.

The database is defined by `supabase/migrations/*.sql` and the function by `supabase/functions/ingest`. `config.toml`
sets `verify_jwt = false`, because the function authenticates its own `vst_…` tokens. SQL tests live in
`supabase/tests` (`npx supabase test db` against a local stack).

## Deploy & publish

Credentials live in `.secrets.env` at the repo root (gitignored; each key documents where to get it). The scripts
read it and never print secrets:

| Script | What it does |
| --- | --- |
| `scripts/deploy-dashboard.sh` | Build the dashboard and deploy it to Vercel production (project `sbk-codetracker`) |
| `scripts/configure-auth.sh <url>` | Supabase Auth: site URL, redirect list, GitHub login, Resend SMTP (when keys are set) |
| `scripts/publish-extension.sh` | Package the extension; publish to the VS Code Marketplace (`VSCE_PAT`) and Open VSX (`OVSX_PAT`) |

For a release: bump `version` in `extension/package.json`, add a CHANGELOG entry, then run the publish script.

### Status (2026-11-30)

- Dashboard: **https://sbk-codetracker.vercel.app** (Vercel).
- Auth: site URL and redirects set, GitHub login on, minimum password length 10.
- Open VSX: published as `sbkcodetracker.sbk-codetracker`.
- To do:
  - **VS Code Marketplace**: create publisher `sbkcodetracker` + token, put them in `.secrets.env`, run the publish
    script.
  - **Email**: verify a domain you own in Resend, set `RESEND_FROM_EMAIL` on it, re-run `configure-auth.sh`. Until
    then the built-in sender only emails members of your Supabase org (≈2/hour); GitHub login works for everyone.
  - **Leaked-password protection**: needs the Supabase Pro plan.
