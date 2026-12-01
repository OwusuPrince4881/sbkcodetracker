import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { supabase } from "../lib/supabase";
import { Kbd } from "./ui";

/**
 * ⌘K / Ctrl+K palette. Opened many times a day from the keyboard, so it
 * appears and disappears instantly — no open/close animation, by design.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const run = (fn: () => void) => () => {
    onOpenChange(false);
    fn();
  };
  const go = (to: string) => run(() => navigate(to));
  const range = (r: string) =>
    run(() =>
      navigate(
        `${pathname.startsWith("/app/settings") || pathname.startsWith("/app/goals") ? "/app" : pathname}?range=${r}`,
      ),
    );

  const item =
    "flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-[13px] text-ink-2 data-[selected=true]:bg-surface-3 data-[selected=true]:text-ink";
  const group =
    "px-1 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-ink-3";

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command menu"
      overlayClassName="fixed inset-0 z-50 bg-black/50"
      contentClassName="fixed left-1/2 top-[14vh] z-50 w-[min(560px,92vw)] -translate-x-1/2 overflow-hidden rounded-xl border border-line-strong bg-surface shadow-2xl"
    >
      <div className="flex items-center gap-2 border-b border-line px-4">
        <span className="font-mono text-sm text-accent-ink">&gt;</span>
        <Command.Input
          value={search}
          onValueChange={setSearch}
          placeholder="Type a command or search…"
          className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
        />
        <Kbd>esc</Kbd>
      </div>
      <Command.List className="max-h-[360px] overflow-y-auto py-1">
        <Command.Empty className="px-4 py-8 text-center text-sm text-ink-3">
          No results.
        </Command.Empty>
        <Command.Group heading="Go to" className={group}>
          <Command.Item className={item} onSelect={go("/app")}>
            Overview
          </Command.Item>
          <Command.Item className={item} onSelect={go("/app/projects")}>
            Projects
          </Command.Item>
          <Command.Item className={item} onSelect={go("/app/activity")}>
            Activity
          </Command.Item>
          <Command.Item className={item} onSelect={go("/app/goals")}>
            Goals &amp; streaks
          </Command.Item>
          <Command.Item className={item} onSelect={go("/app/settings")}>
            Settings
          </Command.Item>
          <Command.Item className={item} onSelect={go("/app/welcome")}>
            Connect an editor (setup guide)
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Date range" className={group}>
          <Command.Item className={item} onSelect={range("today")}>
            Today
          </Command.Item>
          <Command.Item className={item} onSelect={range("7d")}>
            Last 7 days
          </Command.Item>
          <Command.Item className={item} onSelect={range("30d")}>
            Last 30 days
          </Command.Item>
          <Command.Item className={item} onSelect={range("90d")}>
            Last 90 days
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Actions" className={group}>
          <Command.Item
            className={item}
            keywords={["token", "api", "key"]}
            onSelect={go("/app/settings")}
          >
            Create an API token
          </Command.Item>
          <Command.Item
            className={item}
            onSelect={run(async () => {
              await navigator.clipboard.writeText(window.location.origin);
              toast.success("Dashboard URL copied");
            })}
          >
            Copy dashboard URL
          </Command.Item>
          <Command.Item
            className={item}
            keywords={["logout", "log out"]}
            onSelect={run(() => supabase.auth.signOut())}
          >
            Sign out
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
