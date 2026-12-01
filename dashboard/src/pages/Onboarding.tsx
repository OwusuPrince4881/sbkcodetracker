import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Confetti } from "../components/motion";
import { Pip, usePrefersReducedMotion, type PipState } from "../components/Pip";
import { Button, Kbd } from "../components/ui";
import { useCreateToken, useDevices, useProfile, useUpdateProfile, type Role } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDuration } from "../lib/format";

const ROLES: { id: Role; glyph: string; label: string; line: string; goal: number }[] = [
  {
    id: "frontend",
    glyph: "</>",
    label: "Frontend",
    line: "Pixels, components and the occasional CSS duel. Nice.",
    goal: 120,
  },
  {
    id: "backend",
    glyph: "{ }",
    label: "Backend",
    line: "APIs, queues and databases. My kind of plumbing.",
    goal: 120,
  },
  {
    id: "fullstack",
    glyph: "<=>",
    label: "Full-stack",
    line: "Both ends of the wire. Respect.",
    goal: 150,
  },
  {
    id: "mobile",
    glyph: "[▯]",
    label: "Mobile",
    line: "Thumb-first interfaces. Fancy.",
    goal: 120,
  },
  {
    id: "data",
    glyph: "Σ",
    label: "Data & ML",
    line: "Notebooks, models and very large CSVs.",
    goal: 90,
  },
  {
    id: "devops",
    glyph: "$_",
    label: "DevOps",
    line: "Pipelines, clusters and YAML. So much YAML.",
    goal: 90,
  },
  {
    id: "student",
    glyph: "++",
    label: "Learning",
    line: "Learning out loud. Streaks help a lot here.",
    goal: 60,
  },
  {
    id: "other",
    glyph: "…",
    label: "Something else",
    line: "Builders come in every shape. Like me — a cursor.",
    goal: 60,
  },
];

const STEPS = ["hello", "role", "goal", "connect"] as const;
type Step = (typeof STEPS)[number];

/** Types a line out like a terminal (first-time delight; instant for reduced motion). */
function TypeLine({ text, className = "" }: { text: string; className?: string }) {
  const reduce = usePrefersReducedMotion();
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (reduce) return setN(text.length);
    setN(0);
    const id = setInterval(
      () => setN((v) => (v >= text.length ? (clearInterval(id), v) : v + 1)),
      22,
    );
    return () => clearInterval(id);
  }, [text, reduce]);
  return (
    <span className={className} aria-label={text}>
      <span aria-hidden>{text.slice(0, n)}</span>
      <span
        aria-hidden
        className="caret ml-0.5 inline-block h-[1.05em] w-[0.5ch] translate-y-[0.15em] bg-accent"
      />
    </span>
  );
}

function Bubble({ children }: { children: ReactNode }) {
  return (
    <div className="relative max-w-xs rounded-lg border border-line-strong bg-surface px-4 py-3 font-mono text-[13px] leading-relaxed text-ink">
      {children}
      <span
        className="absolute -bottom-[7px] left-8 size-3 rotate-45 border-r border-b border-line-strong bg-surface"
        aria-hidden
      />
    </div>
  );
}

function StepDots({ step }: { step: Step }) {
  const idx = STEPS.indexOf(step);
  return (
    <div className="flex gap-1.5" aria-label={`Step ${idx + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <div key={s} className="h-1 w-10 overflow-hidden rounded-full bg-surface-3">
          <div
            className="h-full w-full origin-left rounded-full bg-accent"
            style={{
              transform: `scaleX(${i <= idx ? 1 : 0})`,
              transition: "transform 400ms var(--ease-out)",
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function Onboarding() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const createToken = useCreateToken();
  const startedAt = useRef(Date.now());

  const [step, setStep] = useState<Step>("hello");
  const [role, setRole] = useState<Role | null>(null);
  const [goal, setGoal] = useState(120);
  const [token, setToken] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(0);

  const devices = useDevices(step === "connect" ? 4000 : undefined);
  const connected = (devices.data ?? []).find(
    (d) => Date.parse(d.last_seen_at) > startedAt.current - 15_000,
  );
  const alreadyConnected = (devices.data ?? []).length > 0;

  useEffect(() => {
    if (profile?.role) setRole(profile.role);
  }, [profile?.role]);
  useEffect(() => {
    if (connected) setConfetti((c) => (c === 0 ? Date.now() : c));
  }, [connected]);

  const name = profile?.display_name ?? session?.user.email?.split("@")[0] ?? "friend";
  const roleInfo = ROLES.find((r) => r.id === role);

  const finish = async () => {
    await update.mutateAsync({
      role,
      daily_goal_minutes: goal,
      onboarded_at: new Date().toISOString(),
    });
    navigate("/app", { replace: true });
  };

  const goalMood: { state: PipState; line: string } =
    goal <= 45
      ? { state: "idle", line: "Small, steady steps. Those add up." }
      : goal <= 180
        ? { state: "typing", line: "A solid daily rhythm. I like it." }
        : { state: "celebrating", line: "Big energy! I'll cheer you on." };

  let pipState: PipState = "idle";
  let line = "";
  if (step === "hello") {
    pipState = "waving";
    line = `hello, ${name}! I'm Pip.`;
  } else if (step === "role") {
    pipState = role ? "typing" : "listening";
    line = roleInfo?.line ?? "So… what do you mostly build?";
  } else if (step === "goal") {
    pipState = goalMood.state;
    line = goalMood.line;
  } else {
    pipState = connected ? "celebrating" : token ? "listening" : "idle";
    line = connected
      ? `Got it! ${connected.editor} is talking to me.`
      : token
        ? "Paste the token in your editor. I'm listening…"
        : "Last step: connect your editor.";
  }

  return (
    <div className="mx-auto grid min-h-[calc(100dvh-9rem)] max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Confetti fire={confetti} />

      <section key={step} className="enter order-2 lg:order-1">
        <StepDots step={step} />

        {step === "hello" && (
          <div className="mt-8">
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Welcome to <span className="font-mono text-accent-ink">CodeTracker</span>
            </h1>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-ink-2">
              I live in your editor's cursor and keep an honest log of your coding time — projects,
              languages, commits and streaks. No file contents, ever. Setup takes about a minute.
            </p>
            <div className="mt-8 flex items-center gap-3">
              <Button variant="primary" onClick={() => setStep("role")}>
                Let's go →
              </Button>
              <button className="text-xs text-ink-3 hover:text-ink" onClick={finish}>
                Skip setup
              </button>
            </div>
          </div>
        )}

        {step === "role" && (
          <div className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              What do you mostly build?
            </h1>
            <p className="mt-2 text-sm text-ink-2">
              I'll tune your suggested goal and how I talk to you.
            </p>
            <div
              className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4"
              role="radiogroup"
              aria-label="What you build"
            >
              {ROLES.map((r, i) => (
                <button
                  key={r.id}
                  role="radio"
                  aria-checked={role === r.id}
                  onClick={() => {
                    setRole(r.id);
                    setGoal(r.goal);
                  }}
                  style={{ "--i": i } as CSSProperties}
                  className={`enter press flex flex-col items-start gap-3 rounded-lg border p-3 text-left ${
                    role === r.id
                      ? "border-accent bg-accent-soft shadow-[0_0_0_3px_var(--accent-soft)]"
                      : "border-line bg-surface hover:border-line-strong"
                  }`}
                >
                  <span className="font-mono text-sm text-accent-ink">{r.glyph}</span>
                  <span className="text-[13px] font-medium text-ink">{r.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-8 flex gap-3">
              <Button onClick={() => setStep("hello")}>Back</Button>
              <Button variant="primary" disabled={!role} onClick={() => setStep("goal")}>
                Continue →
              </Button>
            </div>
          </div>
        )}

        {step === "goal" && (
          <div className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Set a daily coding goal
            </h1>
            <p className="mt-2 text-sm text-ink-2">
              The status bar in your editor shows progress toward it. You can change it any time.
            </p>
            <div className="mt-8 rounded-lg border border-line bg-surface p-6">
              <div className="num text-5xl font-medium text-ink">{formatDuration(goal * 60)}</div>
              <div className="mt-1 font-mono text-xs text-ink-3">per day</div>
              <input
                type="range"
                min={15}
                max={480}
                step={15}
                value={goal}
                onChange={(e) => setGoal(Number(e.target.value))}
                aria-label="Daily goal in minutes"
                className="mt-6 w-full accent-[var(--accent)]"
              />
              {/* labels sit at their true position on the linear 15m–8h track */}
              <div className="relative mt-2 h-3 font-mono text-[10px] text-ink-3" aria-hidden>
                {[
                  [15, "15m"],
                  [120, "2h"],
                  [240, "4h"],
                  [480, "8h"],
                ].map(([m, l]) => {
                  const pct = ((Number(m) - 15) / (480 - 15)) * 100;
                  return (
                    <span
                      key={l}
                      className="absolute top-0"
                      style={{
                        left: `${pct}%`,
                        transform:
                          pct === 0
                            ? "none"
                            : pct === 100
                              ? "translateX(-100%)"
                              : "translateX(-50%)",
                      }}
                    >
                      {l}
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="mt-8 flex gap-3">
              <Button onClick={() => setStep("role")}>Back</Button>
              <Button variant="primary" onClick={() => setStep("connect")}>
                Continue →
              </Button>
            </div>
          </div>
        )}

        {step === "connect" && (
          <div className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Connect your editor</h1>
            <ol className="mt-6 space-y-3">
              <li
                className="enter rounded-lg border border-line bg-surface p-4"
                style={{ "--i": 0 } as CSSProperties}
              >
                <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <span className="font-mono text-accent-ink">01</span> Install the extension
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
                  In Cursor, Antigravity or VSCodium, search{" "}
                  <span className="font-mono text-ink">SBK CodeTracker</span> in Extensions (it's on{" "}
                  <a
                    className="text-accent-ink underline"
                    href="https://open-vsx.org/extension/sbkcodetracker/sbk-codetracker"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open VSX
                  </a>
                  ). VS Code Marketplace listing coming soon.
                </p>
              </li>
              <li
                className="enter rounded-lg border border-line bg-surface p-4"
                style={{ "--i": 1 } as CSSProperties}
              >
                <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <span className="font-mono text-accent-ink">02</span> Create a token for this
                  editor
                </div>
                {token ? (
                  <div className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-xs text-ink">
                      {token}
                    </code>
                    <Button
                      onClick={async () => {
                        await navigator.clipboard.writeText(token);
                        toast.success("Token copied — paste it in your editor");
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                ) : (
                  <Button
                    className="mt-2"
                    variant="primary"
                    disabled={createToken.isPending}
                    onClick={() =>
                      createToken.mutate(
                        `${navigator.platform.startsWith("Win") ? "Windows" : "My"} computer`,
                        {
                          onSuccess: (t) => setToken(t.token),
                          onError: (e) => toast.error(e.message),
                        },
                      )
                    }
                  >
                    {createToken.isPending ? "Generating…" : "Generate token"}
                  </Button>
                )}
              </li>
              <li
                className="enter rounded-lg border border-line bg-surface p-4"
                style={{ "--i": 2 } as CSSProperties}
              >
                <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <span className="font-mono text-accent-ink">03</span> Paste it in your editor
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-ink-2">
                  <Kbd>Ctrl</Kbd>+<Kbd>Shift</Kbd>+<Kbd>P</Kbd> →{" "}
                  <span className="font-mono text-ink">SBK CodeTracker: Set API Token</span>
                </p>
              </li>
            </ol>

            <div
              className={`mt-5 flex items-center justify-between gap-3 rounded-lg border p-4 ${
                connected ? "border-good/50 bg-good/10" : "border-dashed border-line-strong"
              }`}
              role="status"
            >
              <span className="text-sm text-ink-2">
                {connected ? (
                  <span className="text-ink">
                    ✓ Connected: <span className="font-mono">{connected.editor}</span>
                    {connected.name ? ` on ${connected.name}` : ""}
                  </span>
                ) : (
                  <span className="font-mono text-xs">waiting for your first heartbeat…</span>
                )}
              </span>
              {connected || alreadyConnected ? (
                <Button variant="primary" onClick={finish} disabled={update.isPending}>
                  Open my dashboard →
                </Button>
              ) : (
                <button className="text-xs text-ink-3 hover:text-ink" onClick={finish}>
                  I'll do it later
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <aside className="order-1 flex flex-col items-center gap-3 lg:order-2" aria-live="polite">
        <Bubble>
          <TypeLine key={line} text={line} />
        </Bubble>
        <div className="relative">
          <div
            className="absolute inset-x-6 bottom-2 top-10 -z-10 rounded-full bg-accent-soft blur-2xl"
            aria-hidden
          />
          <Pip state={pipState} size={220} />
        </div>
      </aside>
    </div>
  );
}
