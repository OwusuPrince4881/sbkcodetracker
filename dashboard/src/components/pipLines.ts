/** What Pip says. Context lines use real stats; the rest keep the vibe going. */

export type LineKind = "context" | "bars" | "rizz" | "hype";
export interface PipLine {
  text: string;
  kind: LineKind;
}

export interface PipContext {
  page: "overview" | "projects" | "activity" | "goals" | "settings" | "other";
  name: string;
  todaySeconds: number;
  goalSeconds: number;
  streak: number;
  now: Date;
}

export const BARS = [
  "Push to main with no fear — tests all green, the path is clear.",
  "Bugs come and bugs go, but your commit log keeps the flow.",
  "Ship it clean, ship it fast, every PR better than the last.",
  "Ctrl+S is a ritual, consistency's habitual.",
  "Null pointers can't stop the vision — you debug with precision.",
  "Lint clean, logic tight — you code by day and ship by night.",
  "Refactor the mess, compile the best, one more commit, then we rest.",
  "Merge conflicts? Please. You resolve them with ease.",
  "They said it wouldn't compile. You said: watch me, in style.",
  "Green checks on the board, every keystroke's a reward.",
  "From `hello world` to prod at scale — consistency never fails.",
  "Stack traces don't scare you, you read them like a story — every bug you squash is another round of glory.",
];

export const RIZZ = [
  "Are you a git merge? Because you just resolved all my conflicts.",
  "Are you a semicolon? Because without you, nothing works.",
  "You must be a 200 OK, because everything's going right.",
  "Are you an API? Because I'd call you all day.",
  "You're the `await` to my `async`.",
  "Is your code open source? Because I'd love to contribute.",
  "You had me at `hello world`.",
  "Are you a promise? Because I'm definitely going to keep you.",
  "My respect for your commits is like a `while (true)` — it never ends.",
  "You must be CSS grid, because everything lines up when you're here.",
  "Are you dark mode? Because you're easy on the eyes.",
  "If you were a function, you'd be pure — no side effects, just results.",
];

export const HYPE = [
  "Small commits, big wins.",
  "The bug is scared of you. You can tell because it's hiding.",
  "Code today, flex tomorrow.",
  "Future you will thank present you for this commit.",
  "Every expert was once a beginner who refused to quit.",
  "One more function. You've got this.",
  "You're not stuck — you're loading. Big difference.",
  "Read the error message. Then crush it.",
  "Consistency beats intensity. Show up, ship something.",
  "Senior energy detected. Keep going.",
];

function fmt(seconds: number): string {
  const m = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
}

/** Lines that only make sense right now, from real stats. Most relevant first. */
export function contextLines(c: PipContext): string[] {
  const out: string[] = [];
  const h = c.now.getHours();
  const day = c.now.getDay();
  const pct = c.goalSeconds > 0 ? Math.round((c.todaySeconds / c.goalSeconds) * 100) : 0;
  const left = c.goalSeconds - c.todaySeconds;

  if (h < 5) {
    out.push(
      `It's ${c.now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Commit, push, sleep — legends rest too.`,
    );
  }
  if (c.goalSeconds > 0 && c.todaySeconds >= c.goalSeconds) {
    out.push(`Goal smashed — ${fmt(c.todaySeconds)} today. Absolute 10x energy, ${c.name}.`);
  } else if (c.goalSeconds > 0 && pct >= 50) {
    out.push(`${fmt(left)} to go. You're cooking, ${c.name}.`);
  } else if (c.goalSeconds > 0 && c.todaySeconds > 0) {
    out.push(`${pct}% of today's goal. Warm up those fingers — the next hour is yours.`);
  } else if (h >= 12) {
    out.push("No code yet today. One small commit keeps the streak alive.");
  }
  if (c.streak >= 7)
    out.push(`${c.streak} days straight. That's not a streak, that's a lifestyle.`);
  else if (c.streak >= 2) out.push(`${c.streak}-day streak! Don't break the chain.`);
  if (h >= 5 && h < 11) out.push(`Fresh morning, fresh repo energy. Let's build, ${c.name}.`);
  if (day === 0 || day === 6)
    out.push("Weekend coding? Respect. Don't forget to touch grass after.");

  const page: Partial<Record<PipContext["page"], string>> = {
    projects: "Every project here started as an empty folder. Look at you now.",
    activity: "Commits, test runs, debug sessions — that's a résumé right there.",
    goals:
      c.streak > 0
        ? `Streak at ${c.streak}. Let's make tomorrow ${c.streak + 1}.`
        : "Day one of a streak starts with one commit. Today?",
    settings: "Tweak away — I'll keep counting every focused minute.",
  };
  const pageLine = page[c.page];
  if (pageLine) out.push(pageLine);
  return out;
}

/** Picks the next line of a kind, skipping anything said recently. */
export function pickLine(kind: LineKind, c: PipContext, recent: string[]): PipLine {
  const pool =
    kind === "context" ? contextLines(c) : kind === "bars" ? BARS : kind === "rizz" ? RIZZ : HYPE;
  if (pool.length === 0) return pickLine("hype", c, recent);
  const fresh = pool.filter((t) => !recent.includes(t));
  const choices = fresh.length ? fresh : pool;
  // Context lines are ordered by relevance; everything else is random.
  const text =
    kind === "context" ? choices[0]! : choices[Math.floor(Math.random() * choices.length)]!;
  return { text, kind };
}
