import { useIsFetching } from "@tanstack/react-query";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import { Toaster } from "sonner";
import { useProfile, useRange } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PRESETS } from "../lib/range";
import { supabase } from "../lib/supabase";
import { CommandPalette } from "./CommandPalette";
import { LiquidBackdrop } from "./LiquidBackdrop";
import { PipCompanion } from "./PipCompanion";
import { ProgressLine } from "./motion";
import { Kbd, Skeleton } from "./ui";

/** Nav icon; `name` hooks the per-icon micro-interaction in index.css (.ico-*). */
const icon = (name: string, d: ReactNode) => (
  <svg
    viewBox="0 0 16 16"
    className={`ico ico-${name} size-4 shrink-0`}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {d}
  </svg>
);

const NAV = [
  {
    to: "/app",
    label: "Overview",
    end: true,
    icon: icon(
      "overview",
      <>
        <path d="M2 13.5h12" />
        <path className="bar b1" d="M4 11V7" />
        <path className="bar b2" d="M8 11V3" />
        <path className="bar b3" d="M12 11V6" />
      </>,
    ),
  },
  {
    to: "/app/projects",
    label: "Projects",
    icon: icon(
      "projects",
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />,
    ),
  },
  {
    to: "/app/activity",
    label: "Activity",
    icon: icon("activity", <path className="pulse" d="M1.5 8.5h3l2-5 3 9 2-4h3" />),
  },
  {
    to: "/app/goals",
    label: "Goals & streaks",
    icon: icon(
      "goals",
      <>
        <circle className="ring-o" cx="8" cy="8" r="6" />
        <circle className="ring-i" cx="8" cy="8" r="2.5" />
      </>,
    ),
  },
  {
    to: "/app/settings",
    label: "Settings",
    icon: icon(
      "settings",
      <>
        <circle cx="8" cy="8" r="2" />
        <path d="M8 1.5v2m0 9v2M1.5 8h2m9 0h2M3.4 3.4l1.4 1.4m6.4 6.4 1.4 1.4m0-9.2-1.4 1.4M4.8 11.2l-1.4 1.4" />
      </>,
    ),
  },
];

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo flex items-center gap-2 font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
        <rect width="32" height="32" rx="7" fill="var(--accent)" />
        <path
          className="logo-pulse"
          d="M5 17h5l3-8 6 15 3-7h5"
          fill="none"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-[15px]">
          SBK <span className="font-mono font-medium text-accent-ink">CodeTracker</span>
        </span>
      )}
    </span>
  );
}

function RangePicker() {
  const [params, setParams] = useSearchParams();
  const range = useRange();
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    ["range", "from", "to"].forEach((k) => p.delete(k));
    Object.entries(next).forEach(([k, v]) => p.set(k, v));
    setParams(p, { replace: true });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Date range"
        className="inline-flex rounded-md border border-line bg-surface p-0.5"
      >
        {PRESETS.map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={range.preset === p.id}
            onClick={() => set({ range: p.id })}
            className={`press rounded-[5px] px-2.5 py-1 text-xs font-medium ${
              range.preset === p.id ? "bg-surface-3 text-ink" : "text-ink-2 hover:text-ink"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1 text-xs text-ink-2">
        <span className="sr-only">From</span>
        <input
          type="date"
          value={range.from}
          max={range.to}
          onChange={(e) => e.target.value && set({ from: e.target.value, to: range.to })}
          className="num h-8 rounded-md border border-line bg-surface px-2 text-xs text-ink"
        />
        <span className="text-ink-3">→</span>
        <span className="sr-only">To</span>
        <input
          type="date"
          value={range.to}
          min={range.from}
          onChange={(e) => e.target.value && set({ from: range.from, to: e.target.value })}
          className="num h-8 rounded-md border border-line bg-surface px-2 text-xs text-ink"
        />
      </label>
    </div>
  );
}

export function AppLayout() {
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const fetching = useIsFetching() > 0;
  const [paletteOpen, setPaletteOpen] = useState(false);

  // First visit: send new users to the guided setup once.
  useEffect(() => {
    if (profile && !profile.onboarded_at && pathname !== "/app/welcome")
      navigate("/app/welcome", { replace: true });
  }, [profile, pathname, navigate]);

  const onboarding = pathname === "/app/welcome";
  const showRange =
    !onboarding && !pathname.startsWith("/app/settings") && !pathname.startsWith("/app/goals");
  const current = NAV.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  const title = onboarding ? "Welcome" : (current?.label ?? "");

  return (
    <>
      {/* Overlays live outside the grid: Sonner renders an in-flow <section>. */}
      <ProgressLine active={fetching} />
      <Toaster
        theme="system"
        position="bottom-right"
        offset={{ bottom: 112, right: 16 }}
        toastOptions={{
          className: "!bg-surface !text-ink !border-line-strong !font-sans !text-[13px]",
        }}
      />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      {!onboarding && <PipCompanion />}

      <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[232px_1fr]">
        <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
          <div className="flex h-12 items-center justify-between border-line px-4 lg:border-b">
            <Logo />
          </div>
          <nav className="flex gap-0.5 overflow-x-auto px-2 py-2 lg:flex-col" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `nav-item press flex items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] ${
                    isActive
                      ? "bg-surface-3 font-medium text-ink"
                      : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                  }`
                }
              >
                {n.icon}
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto hidden border-t border-line px-4 py-3 text-xs lg:block">
            <div className="truncate text-ink-2" title={session?.user.email}>
              {profile?.display_name ?? session?.user.email}
            </div>
            <button
              className="mt-1 text-ink-3 underline-offset-2 hover:text-ink hover:underline"
              onClick={() => supabase.auth.signOut()}
            >
              Sign out
            </button>
          </div>
        </aside>

        <div className="relative min-w-0">
          {/* First-run welcome gets the interactive Liquid Grid behind it. */}
          {onboarding && (
            <LiquidBackdrop
              intensity={80}
              className="[mask-image:radial-gradient(ellipse_70%_75%_at_50%_45%,black_35%,transparent_90%)]"
            />
          )}
          <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur sm:px-8">
            <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-ink-3">
              <span className="truncate">sbk-codetracker</span>
              <span aria-hidden>/</span>
              <span className="truncate text-ink">{title.toLowerCase()}</span>
            </div>
            <button
              onClick={() => setPaletteOpen(true)}
              className="search-btn press flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-xs text-ink-3 hover:border-line-strong hover:text-ink-2"
            >
              <svg
                viewBox="0 0 16 16"
                className="ico ico-search size-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.5 10.5 3 3" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:inline">Search or jump to…</span>
              <span className="flex gap-0.5">
                <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd>
              </span>
            </button>
          </header>

          <main className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-8">
            {!onboarding && (
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
                {showRange && <RangePicker />}
              </div>
            )}
            <Suspense fallback={<Skeleton className="h-72" />}>
              {/* keyed by route: each page arrives with a short rise instead of teleporting */}
              <div key={pathname} className="enter">
                <Outlet />
              </div>
            </Suspense>
          </main>
        </div>
      </div>
    </>
  );
}
