/**
 * Product illustrations for the landing page, built from the same tokens as the
 * real dashboard (so they follow light/dark). Numbers are an example week.
 */
import type { ReactNode } from "react";

const LANG = [
  { name: "TypeScript", color: "var(--series-1)" },
  { name: "Python", color: "var(--series-3)" },
  { name: "Go", color: "var(--series-2)" },
];

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function Window({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-line-strong bg-bg text-left font-sans shadow-2xl ${className}`}
    >
      <div className="flex items-center gap-1.5 border-b border-line bg-surface px-3 py-2">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 font-mono text-[11px] text-ink-3">{title}</span>
      </div>
      {children}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5">
      <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-ink-3">{label}</div>
      <div className="num mt-1.5 text-lg font-medium leading-none text-ink">{value}</div>
      <div className="mt-1.5 text-[10px] text-ink-2">{sub}</div>
    </div>
  );
}

export function DashboardMock() {
  const r = rand(7);
  const days = Array.from({ length: 14 }, (_, i) => {
    const off = i % 7 === 5 || i % 7 === 6;
    const total = off ? 0.15 + r() * 0.25 : 0.45 + r() * 0.55;
    return [total * 0.6, total * 0.28, total * 0.12];
  });
  return (
    <Window title="sbk-codetracker / overview">
      <div className="space-y-3 p-3 sm:p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile label="Total" value="31h 12m" sub="6 of 7 days active" />
          <Tile label="Daily average" value="5h 12m" sub="on active days" />
          <Tile
            label="Today"
            value="3h 40m"
            sub={
              <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-surface-3">
                <span className="block h-full w-[73%] rounded-full bg-accent" />
              </span>
            }
          />
          <Tile label="Streak" value="12 days" sub="Longest: 31" />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1.6fr_1fr]">
          <div className="rounded-lg border border-line bg-surface p-3">
            <div className="text-[11px] font-medium text-ink">Daily coding time</div>
            <div className="mt-3 flex h-28 items-end gap-[5px]">
              {days.map((d, i) => (
                <div key={i} className="flex h-full flex-1 flex-col-reverse gap-px">
                  {d.map((v, j) => (
                    <div
                      key={j}
                      className="rounded-[2px]"
                      style={{ height: `${v * 100}%`, background: LANG[j]!.color }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface p-3">
            <div className="text-[11px] font-medium text-ink">Languages</div>
            <div className="mt-3 space-y-2.5">
              {[
                ["TypeScript", 58, LANG[0]!.color],
                ["Python", 24, LANG[1]!.color],
                ["Go", 11, LANG[2]!.color],
                ["Other", 7, "var(--series-other)"],
              ].map(([n, p, c]) => (
                <div key={n as string}>
                  <div className="flex justify-between text-[10px] text-ink-2">
                    <span>{n}</span>
                    <span className="num">{p}%</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-3">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${p}%`, background: c as string }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Window>
  );
}

export function ProjectsMock() {
  const rows: [string, string, number, string, string][] = [
    ["api-gateway", "Go · main", 9.7, "9h 40m", LANG[2]!.color],
    ["sbk-dashboard", "TypeScript · feat/onboarding", 7.1, "7h 05m", LANG[0]!.color],
    ["ml-notebooks", "Python · experiments", 4.4, "4h 22m", LANG[1]!.color],
    ["mobile-app", "TypeScript · release/2.3", 3.2, "3h 12m", LANG[0]!.color],
    ["dotfiles", "Shell · main", 0.6, "38m", "var(--series-other)"],
  ];
  return (
    <Window title="sbk-codetracker / projects">
      <div className="divide-y divide-line p-1 sm:p-2">
        {rows.map(([name, meta, h, label, color]) => (
          <div
            key={name}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-3 py-3"
          >
            <div className="min-w-0">
              <div className="truncate font-mono text-[12px] text-ink">{name}</div>
              <div className="truncate text-[10px] text-ink-3">{meta}</div>
            </div>
            <div className="num text-[12px] text-ink">{label}</div>
            <div className="col-span-2 h-1.5 rounded-full bg-surface-3">
              <div
                className="h-full rounded-full"
                style={{ width: `${(h / 9.7) * 100}%`, background: color }}
              />
            </div>
          </div>
        ))}
      </div>
    </Window>
  );
}

export function ActivityMock() {
  const cats: [string, number, string][] = [
    ["Coding", 64, "var(--series-1)"],
    ["Debugging", 14, "var(--series-2)"],
    ["Building & testing", 9, "var(--series-3)"],
    ["Terminal", 7, "var(--series-4)"],
    ["Reviewing diffs", 6, "var(--series-7)"],
  ];
  const log: [string, string, string][] = [
    ["14:32", "Debug session · api-gateway", "18m"],
    ["14:05", "npm test · sbk-dashboard", "2m 41s"],
    ["13:48", "Commit a41f2c · +212 −37", "feat: onboarding"],
    ["13:10", "Reviewed diff · 6 files", "9m"],
  ];
  return (
    <Window title="sbk-codetracker / activity">
      <div className="space-y-4 p-4">
        <div>
          <div className="text-[11px] font-medium text-ink">Beyond typing — this week</div>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full">
            {cats.map(([n, p, c]) => (
              <div key={n} style={{ width: `${p}%`, background: c }} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {cats.map(([n, p, c]) => (
              <span key={n} className="flex items-center gap-1.5 text-[10px] text-ink-2">
                <span className="size-2 rounded-sm" style={{ background: c }} />
                {n} <span className="num text-ink-3">{p}%</span>
              </span>
            ))}
          </div>
        </div>
        <div className="divide-y divide-line rounded-lg border border-line bg-surface">
          {log.map(([t, what, d]) => (
            <div key={t} className="flex items-center gap-3 px-3 py-2.5 text-[11px]">
              <span className="num text-ink-3">{t}</span>
              <span className="min-w-0 flex-1 truncate text-ink">{what}</span>
              <span className="num text-ink-2">{d}</span>
            </div>
          ))}
        </div>
      </div>
    </Window>
  );
}

export function WritingMock() {
  const parts: [string, number, string, string][] = [
    ["Typed", 71, "var(--series-1)", "41,280 chars"],
    ["AI / bulk inserts", 20, "var(--series-7)", "11,630 chars"],
    ["Pasted", 9, "var(--series-4)", "5,240 chars"],
  ];
  return (
    <div className="w-full max-w-sm space-y-5 text-left font-sans">
      <div className="flex items-end gap-3">
        <span className="num text-5xl font-medium tracking-tight text-ink">71%</span>
        <span className="mb-1.5 text-sm text-ink-2">typed by hand this week</span>
      </div>
      <div className="flex h-4 overflow-hidden rounded-full">
        {parts.map(([n, p, c]) => (
          <div key={n} style={{ width: `${p}%`, background: c }} />
        ))}
      </div>
      <div className="divide-y divide-line rounded-xl border border-line bg-bg">
        {parts.map(([n, p, c, chars]) => (
          <div key={n} className="flex items-center gap-3 px-4 py-3 text-[13px]">
            <span className="size-2.5 rounded-sm" style={{ background: c }} />
            <span className="flex-1 text-ink">{n}</span>
            <span className="num text-ink-3">{chars}</span>
            <span className="num w-10 text-right text-ink">{p}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HeatmapMock() {
  const r = rand(11);
  const weeks = 20;
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = i % 7;
    const recent = i > weeks * 7 - 13; // the current 12-day streak
    if (recent) return 2 + Math.floor(r() * 4);
    if (day >= 5) return r() < 0.55 ? 0 : 1 + Math.floor(r() * 2);
    return r() < 0.12 ? 0 : 1 + Math.floor(r() * 5);
  });
  return (
    <div className="w-full max-w-md space-y-5 text-left font-sans">
      <div className="flex items-end gap-8">
        <div>
          <div className="num text-5xl font-medium tracking-tight text-ink">12</div>
          <div className="mt-1 text-sm text-ink-2">day streak</div>
        </div>
        <div>
          <div className="num text-2xl font-medium tracking-tight text-ink-2">31</div>
          <div className="mt-1 text-sm text-ink-3">longest</div>
        </div>
      </div>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]" aria-hidden>
        {cells.map((v, i) => (
          <span
            key={i}
            className="aspect-square rounded-[3px]"
            style={{ background: `var(--seq-${Math.min(5, v)})` }}
          />
        ))}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-[10px] text-ink-3">
        less
        {[0, 1, 2, 3, 4, 5].map((v) => (
          <span
            key={v}
            className="size-2.5 rounded-[2px]"
            style={{ background: `var(--seq-${v})` }}
          />
        ))}
        more
      </div>
    </div>
  );
}

export function PrivacyMock() {
  const line = (k: string, v: string, tone = "text-accent-ink") => (
    <div>
      <span className="text-ink-2">"{k}"</span>
      <span className="text-ink-3">: </span>
      <span className={tone}>{v}</span>
      <span className="text-ink-3">,</span>
    </div>
  );
  return (
    <div className="w-full max-w-md space-y-3 text-left">
      <div className="font-mono text-[11px] text-ink-3">// everything one heartbeat sends</div>
      <pre className="overflow-hidden rounded-xl border border-line bg-bg p-4 font-mono text-[11.5px] leading-6">
        <div className="text-ink-3">{"{"}</div>
        <div className="pl-4">
          {line("time", '"2026-11-30T14:32:07Z"')}
          {line("project", '"api-gateway"')}
          {line("language", '"go"')}
          {line("category", '"debugging"')}
          {line("branch", '"main"')}
          {line("lines_added", "12", "text-[var(--series-4)]")}
          {line("chars_typed", "184", "text-[var(--series-4)]")}
        </div>
        <div className="text-ink-3">{"}"}</div>
      </pre>
      <div className="flex items-center gap-2 font-mono text-[11px] text-ink-2">
        <span className="rounded border border-line-strong px-1.5 py-0.5 text-ink-3 line-through">
          file contents
        </span>
        <span className="rounded border border-line-strong px-1.5 py-0.5 text-ink-3 line-through">
          keystrokes
        </span>
        never sent
      </div>
    </div>
  );
}

export function EditorMock({ pip }: { pip?: ReactNode }) {
  const lines: [string, string][][] = [
    [
      ["kw", "export async function "],
      ["fn", "ship"],
      ["p", "(feature: "],
      ["ty", "Feature"],
      ["p", ") {"],
    ],
    [
      ["p", "  const "],
      ["id", "tests"],
      ["p", " = "],
      ["kw", "await "],
      ["fn", "run"],
      ["p", "(feature.tests);"],
    ],
    [
      ["p", "  if ("],
      ["id", "tests"],
      ["p", ".passed) "],
      ["kw", "return "],
      ["fn", "deploy"],
      ["p", "(feature);"],
    ],
    [["p", "}"]],
  ];
  const tone: Record<string, string> = {
    kw: "text-[#a26bd9] dark:text-[#c792ea]",
    fn: "text-[#2f6fd1] dark:text-[#82aaff]",
    ty: "text-[#b07a00] dark:text-[#ffcb6b]",
    id: "text-[#c45a28] dark:text-[#f78c6c]",
    p: "text-ink-2",
  };
  return (
    <div className="relative w-full max-w-md">
      {pip && <div className="absolute right-6 top-0 z-10 -translate-y-[88%]">{pip}</div>}
      <Window title="ship.ts">
        <pre className="px-4 py-4 font-mono text-[12px] leading-6">
          {lines.map((l, i) => (
            <div key={i} className="flex">
              <span className="mr-4 w-3 select-none text-right text-ink-3">{i + 1}</span>
              <span>
                {l.map(([k, t], j) => (
                  <span key={j} className={tone[k]}>
                    {t}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </pre>
        <div className="flex items-center justify-between bg-accent px-3 py-1 font-mono text-[10.5px] text-white">
          <span>main ↑1</span>
          <span className="flex items-center gap-1.5">
            <svg
              viewBox="0 0 16 16"
              className="size-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden
            >
              <path d="M1.5 8.5h3l2-5 3 9 2-4h3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            3h 40m · 73% of goal
          </span>
        </div>
      </Window>
    </div>
  );
}
