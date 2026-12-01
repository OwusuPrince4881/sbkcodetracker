import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useProfile, useStreaks } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Pip, type PipState } from "./Pip";
import { pickLine, type LineKind, type PipContext, type PipLine } from "./pipLines";

const HIDE_KEY = "sbk.pip.hidden";
const CLICK_CYCLE: LineKind[] = ["bars", "rizz", "hype", "context"];
const KIND_LABEL: Record<LineKind, string> = {
  context: "pip says",
  bars: "bars",
  rizz: "rizz",
  hype: "hype",
};

function pageOf(pathname: string): PipContext["page"] {
  if (pathname === "/app") return "overview";
  for (const p of ["projects", "activity", "goals", "settings"] as const)
    if (pathname.startsWith(`/app/${p}`)) return p;
  return "other";
}

/**
 * Pip, docked bottom-right on every app page. Talks when you arrive on a page
 * and whenever you click it; the bubble leaves on its own after a few seconds.
 * Idle Pip only blinks (no bobbing next to your data). One click hides Pip,
 * and that choice is remembered.
 */
export function PipCompanion() {
  const { pathname } = useLocation();
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const { data: streaks } = useStreaks();

  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === "1");
  const [open, setOpen] = useState(false);
  const [line, setLine] = useState<PipLine | null>(null);
  const [mood, setMood] = useState<PipState>("idle");
  const recent = useRef<string[]>([]);
  const cycle = useRef(0);
  const hovering = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const ctx = useCallback(
    (): PipContext => ({
      page: pageOf(pathname),
      name: profile?.display_name ?? session?.user.email?.split("@")[0] ?? "coder",
      todaySeconds: streaks?.today_seconds ?? 0,
      goalSeconds: streaks?.goal_seconds ?? 0,
      streak: streaks?.current_streak ?? 0,
      now: new Date(),
    }),
    [pathname, profile?.display_name, session?.user.email, streaks],
  );

  const say = useCallback(
    (kind: LineKind) => {
      const c = ctx();
      const next = pickLine(kind, c, recent.current);
      recent.current = [next.text, ...recent.current].slice(0, 10);
      const smashed = c.goalSeconds > 0 && c.todaySeconds >= c.goalSeconds;
      setLine(next);
      setMood(
        next.kind === "bars"
          ? "typing"
          : next.kind === "hype" || (next.kind === "context" && smashed)
            ? "celebrating"
            : "waving",
      );
      setOpen(true);
      clearTimeout(closeTimer.current);
      const scheduleClose = () => {
        closeTimer.current = setTimeout(() => {
          if (hovering.current) return scheduleClose();
          setOpen(false);
          setMood("idle");
        }, 8000);
      };
      scheduleClose();
    },
    [ctx],
  );

  // Arriving on a page: one contextual line, once the page has settled.
  useEffect(() => {
    if (hidden) return;
    const t = setTimeout(() => say("context"), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hidden]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const hide = () => {
    localStorage.setItem(HIDE_KEY, "1");
    setHidden(true);
    setOpen(false);
  };
  const show = () => {
    localStorage.removeItem(HIDE_KEY);
    setHidden(false);
  };

  if (hidden) {
    return (
      <button
        onClick={show}
        className="press fixed bottom-4 right-4 z-40 flex items-center gap-1.5 rounded-full border border-line-strong bg-surface py-1 pl-1 pr-3 font-mono text-[11px] text-ink-3 shadow-lg hover:text-ink"
        aria-label="Wake Pip up"
      >
        <Pip state="sleeping" size={26} className="calm" /> wake pip
      </button>
    );
  }

  const next = () => {
    const kind = CLICK_CYCLE[cycle.current % CLICK_CYCLE.length]!;
    cycle.current++;
    say(kind);
  };

  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-40 flex flex-col items-end gap-1 sm:bottom-4 sm:right-4">
      <div
        className="pip-bubble pointer-events-auto relative mr-2 w-[min(290px,80vw)] rounded-lg border border-line-strong bg-surface p-3 shadow-2xl"
        data-open={open}
        role="status"
        aria-live="polite"
        onMouseEnter={() => (hovering.current = true)}
        onMouseLeave={() => (hovering.current = false)}
      >
        <div className="mb-1.5 flex items-center justify-between">
          <span className="rounded-full border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] text-accent-ink">
            {line ? KIND_LABEL[line.kind] : "pip says"}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={next}
              className="press rounded px-1.5 font-mono text-[11px] text-ink-3 hover:bg-surface-3 hover:text-ink"
              aria-label="Another line"
            >
              ↻ more
            </button>
            <button
              onClick={() => {
                setOpen(false);
                setMood("idle");
              }}
              className="press rounded px-1.5 text-ink-3 hover:bg-surface-3 hover:text-ink"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        </div>
        <p className="font-mono text-[12.5px] leading-relaxed text-ink">{line?.text}</p>
        <button onClick={hide} className="mt-2 font-mono text-[10px] text-ink-3 hover:text-ink-2">
          hide pip
        </button>
        <span
          className="absolute -bottom-[6px] right-10 size-3 rotate-45 border-r border-b border-line-strong bg-surface"
          aria-hidden
        />
      </div>
      <button
        onClick={next}
        className="pip-dock pointer-events-auto rounded-full"
        aria-label="Talk to Pip — bars, rizz and motivation"
        title="Click me for bars, rizz and motivation"
      >
        <Pip state={mood} size={76} className={mood === "idle" ? "calm" : ""} />
      </button>
    </div>
  );
}
