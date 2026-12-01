import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Empty, ErrorNote, Skeleton } from "../components/ui";
import {
  exportAllData,
  useCreateToken,
  useDeleteDevice,
  useDevices,
  useProfile,
  useRevokeToken,
  useTokens,
  useUpdateProfile,
} from "../lib/api";
import { formatRelative } from "../lib/format";
import { rpc, supabase } from "../lib/supabase";

const inputCls = "mt-1 block w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink";

function ProfileCard() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return ["UTC"];
    }
  }, []);
  const [form, setForm] = useState({ display_name: "", timezone: "UTC", idle: 5 });
  useEffect(() => {
    if (profile.data) {
      setForm({
        display_name: profile.data.display_name ?? "",
        timezone: profile.data.timezone,
        idle: Math.round(profile.data.idle_timeout_seconds / 60),
      });
    }
  }, [profile.data]);
  if (!profile.data) return <Skeleton />;
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <Card title="Profile">
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            {
              display_name: form.display_name.trim() || null,
              timezone: form.timezone,
              idle_timeout_seconds: form.idle * 60,
            },
            { onSuccess: () => toast.success("Profile saved") },
          );
        }}
      >
        <label className="text-xs font-medium text-ink-2">
          Display name
          <input
            className={inputCls}
            value={form.display_name}
            maxLength={80}
            onChange={(e) => setForm({ ...form, display_name: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Timezone (decides where a day starts)
          <select
            className={inputCls}
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
          >
            {(zones.includes(form.timezone) ? zones : [form.timezone, ...zones]).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
          {browserTz && browserTz !== form.timezone && (
            <button
              type="button"
              className="mt-1 text-accent-ink underline"
              onClick={() => setForm({ ...form, timezone: browserTz })}
            >
              Use {browserTz}
            </button>
          )}
        </label>
        <label className="text-xs font-medium text-ink-2">
          Idle timeout: {form.idle} min
          <input
            type="range"
            min={2}
            max={30}
            value={form.idle}
            onChange={(e) => setForm({ ...form, idle: Number(e.target.value) })}
            className="mt-3 block w-full accent-[var(--accent)]"
          />
          <span className="mt-1 block font-normal text-ink-3">
            Gaps longer than this between activity are not counted. Applies to past data too.
          </span>
        </label>
        <div className="sm:col-span-3">
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? "Saving…" : update.isSuccess ? "Saved ✓" : "Save profile"}
          </Button>
        </div>
      </form>
      {update.error && (
        <div className="mt-3">
          <ErrorNote error={update.error} />
        </div>
      )}
    </Card>
  );
}

function TokensCard() {
  const tokens = useTokens();
  const create = useCreateToken();
  const revoke = useRevokeToken();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const active = tokens.data?.filter((t) => !t.revoked_at) ?? [];

  return (
    <Card
      title="API tokens"
      subtitle="One token per editor/device. Paste it via “SBK CodeTracker: Set API Token”."
    >
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(name.trim() || "My device", {
            onSuccess: (t) => {
              setCreated({ name: t.name, token: t.token });
              setCopied(false);
              setName("");
            },
          });
        }}
      >
        <input
          aria-label="Token name"
          placeholder="e.g. Work laptop — VS Code"
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
          className="min-w-56 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink"
        />
        <Button type="submit" variant="primary" disabled={create.isPending}>
          Create token
        </Button>
      </form>
      {create.error && (
        <div className="mt-3">
          <ErrorNote error={create.error} />
        </div>
      )}
      {created && (
        <div className="mt-4 rounded-lg border border-accent/50 bg-accent/10 p-4" role="status">
          <div className="text-sm font-medium text-ink">
            Token “{created.name}” created — copy it now, it won't be shown again.
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-surface px-2 py-1.5 text-xs text-ink">
              {created.token}
            </code>
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(created.token);
                setCopied(true);
                toast.success("Token copied — paste it in your editor");
              }}
            >
              {copied ? "Copied ✓" : "Copy"}
            </Button>
          </div>
          <ol className="mt-3 list-decimal space-y-0.5 pl-5 text-xs text-ink-2">
            <li>In VS Code / Cursor open the Command Palette (Ctrl/Cmd+Shift+P).</li>
            <li>Run “SBK CodeTracker: Set API Token” and paste.</li>
          </ol>
        </div>
      )}
      <div className="mt-5">
        {!tokens.data ? (
          <Skeleton className="h-16" />
        ) : active.length === 0 ? (
          <Empty>No active tokens.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {active.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="truncate text-ink">{t.name}</div>
                  <div className="text-xs text-ink-3">
                    <code>{t.token_prefix}…</code> · created {formatRelative(t.created_at)} · last
                    used {formatRelative(t.last_used_at)}
                  </div>
                </div>
                <Button
                  variant="danger"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        `Revoke “${t.name}”? Editors using it stop syncing (their data stays queued locally).`,
                      )
                    )
                      revoke.mutate(t.id, { onSuccess: () => toast(`Revoked “${t.name}”`) });
                  }}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function DevicesCard() {
  const devices = useDevices();
  const remove = useDeleteDevice();
  return (
    <Card title="Devices" subtitle="Editors that have sent data. Removing one keeps its history.">
      {!devices.data ? (
        <Skeleton className="h-16" />
      ) : devices.data.length === 0 ? (
        <Empty>No devices yet.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {devices.data.map((d) => {
            const stale = Date.now() - Date.parse(d.last_seen_at) > 3 * 24 * 3600_000;
            return (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="truncate text-ink">
                    {d.name ?? "Unnamed device"} · {d.editor} {d.editor_version}
                  </div>
                  <div className="text-xs text-ink-3">
                    {d.os} · extension {d.extension_version} · last seen{" "}
                    <span className={stale ? "text-critical" : ""}>
                      {formatRelative(d.last_seen_at)}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  onClick={() =>
                    confirm("Remove this device from the list?") && remove.mutate(d.id)
                  }
                >
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function DataCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmText, setConfirmText] = useState("");

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const blob = await exportAllData();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sbk-codetracker-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    try {
      await rpc("delete_my_account");
      await supabase.auth.signOut();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Card title="Your data">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={download} disabled={busy}>
          Export everything (JSON)
        </Button>
        <span className="text-xs text-ink-3">
          Includes every heartbeat, event and commit stored for your account.
        </span>
      </div>
      <div className="mt-6 border-t border-line pt-5">
        <h3 className="text-sm font-medium text-critical">Delete account</h3>
        <p className="mt-1 text-xs text-ink-2">
          Permanently deletes your account and all tracked data. This cannot be undone.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            aria-label="Type DELETE to confirm"
            placeholder="Type DELETE to confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="rounded-lg border border-line bg-bg px-3 py-2 text-sm text-ink"
          />
          <Button
            variant="danger"
            disabled={confirmText !== "DELETE" || busy}
            onClick={deleteAccount}
          >
            Delete my account
          </Button>
        </div>
      </div>
      {error !== null && (
        <div className="mt-3">
          <ErrorNote error={error} />
        </div>
      )}
    </Card>
  );
}

export function Settings() {
  return (
    <div className="space-y-4">
      <TokensCard />
      <ProfileCard />
      <DevicesCard />
      <DataCard />
    </div>
  );
}
