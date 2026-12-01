import "@fontsource-variable/figtree";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { Logo } from "../components/Layout";
import { LiquidBackdrop } from "../components/LiquidBackdrop";
import { Pip, usePrefersReducedMotion, type PipState } from "../components/Pip";
import { BARS, HYPE, RIZZ } from "../components/pipLines";
import { useAuth } from "../lib/auth";
import "./landing.css";
import {
  ActivityMock,
  DashboardMock,
  EditorMock,
  HeatmapMock,
  PrivacyMock,
  ProjectsMock,
  WritingMock,
} from "./landingMocks";

const EXT_URL = "https://open-vsx.org/extension/sbkcodetracker/sbk-codetracker";
const HEADLINE = "Your coding time, measured honestly.";

const Arrow = ({ up = false }: { up?: boolean }) => (
  <svg
    viewBox="0 0 16 16"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden
  >
    {up ? (
      <path d="M5 11 11 5M6 5h5v5" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M3 8h10m-4-4 4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

/** Types the headline like a terminal; text space is reserved so nothing reflows. */
function TypedHeadline({ text, onDone }: { text: string; onDone: () => void }) {
  const reduce = usePrefersReducedMotion();
  const [n, setN] = useState(reduce ? text.length : 0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (reduce) {
      setN(text.length);
      done.current();
      return;
    }
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      i++;
      setN(i);
      if (i < text.length) t = setTimeout(tick, text[i - 1] === "," ? 220 : 38);
      else done.current();
    };
    t = setTimeout(tick, 350);
    return () => clearTimeout(t);
  }, [text, reduce]);
  return (
    <h1 className="lp-h1 max-w-[15ch] text-balance text-ink" aria-label={text}>
      <span aria-hidden>
        {text.slice(0, n)}
        <span className="lp-caret" data-done={n >= text.length} />
        <span className="invisible">{text.slice(n)}</span>
      </span>
    </h1>
  );
}

/** Visitors can poke Pip on the editor for bars, rizz and hype. */
function LandingPip() {
  const [line, setLine] = useState<string | null>(null);
  const [mood, setMood] = useState<PipState>("typing");
  const n = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const poke = () => {
    const pools: [string[], PipState][] = [
      [RIZZ, "waving"],
      [BARS, "typing"],
      [HYPE, "celebrating"],
    ];
    const [pool, state] = pools[n.current++ % pools.length]!;
    setLine(pool[Math.floor(Math.random() * pool.length)]!);
    setMood(state);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setLine(null);
      setMood("typing");
    }, 7000);
  };
  return (
    <div className="relative">
      <div
        className="pip-bubble absolute bottom-[92%] right-0 w-60 rounded-lg border border-line-strong bg-surface p-3 font-mono text-[12px] leading-relaxed text-ink shadow-2xl"
        data-open={line !== null}
        role="status"
        aria-live="polite"
      >
        {line}
      </div>
      <button
        onClick={poke}
        className="pip-dock rounded-full"
        aria-label="Poke Pip"
        title="Poke me"
      >
        <Pip state={mood} size={104} />
      </button>
      {line === null && (
        <span className="pointer-events-none absolute -left-14 top-5 rotate-[-8deg] font-mono text-[11px] text-ink-3">
          poke me →
        </span>
      )}
    </div>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1296px] items-center gap-10 px-6">
        <Link to="/" aria-label="SBK CodeTracker home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-8 text-[15px] text-ink-2 md:flex" aria-label="Main">
          <a href="#product" className="hover:text-ink">
            Product
          </a>
          <a href="#features" className="hover:text-ink">
            Features
          </a>
          <a href="#developers" className="hover:text-ink">
            Developers
          </a>
          <Link to="/privacy" className="hover:text-ink">
            Privacy
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/login" className="lp-pill lp-pill-line hidden h-10 px-4 sm:inline-flex">
            Sign in
          </Link>
          <Link to="/login" className="lp-pill lp-pill-ink h-10 px-4">
            Get started <Arrow />
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const [typed, setTyped] = useState(false);
  return (
    <section className="relative flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center px-6 pb-16 text-center">
      <LiquidBackdrop className="[mask-image:radial-gradient(ellipse_80%_70%_at_50%_45%,black_30%,transparent_80%)]" />
      <div className="relative flex flex-col items-center">
        <TypedHeadline text={HEADLINE} onDone={() => setTyped(true)} />
        <div
          className="lp-late mt-10 flex flex-wrap items-center justify-center gap-3"
          data-show={typed}
        >
          <Link to="/login" className="lp-pill lp-pill-ink">
            Start tracking <Arrow />
          </Link>
          <a href={EXT_URL} target="_blank" rel="noreferrer" className="lp-pill lp-pill-line">
            Install the extension <Arrow up />
          </a>
        </div>
        <p className="lp-late mt-6 text-sm text-ink-3" data-show={typed}>
          For VS Code, Cursor and Antigravity. No file contents, ever.
        </p>
      </div>
    </section>
  );
}

const VIEWS = [
  { id: "overview", label: "Overview", node: <DashboardMock /> },
  { id: "projects", label: "Projects", node: <ProjectsMock /> },
  { id: "activity", label: "Activity", node: <ActivityMock /> },
] as const;

/** Big black stage with the real product, like a demo reel you can click through. */
function Showcase() {
  const [view, setView] = useState(0);
  return (
    <section id="product" className="scroll-mt-16 px-2 sm:px-3">
      <div className="relative overflow-hidden rounded-[28px] bg-[#07080b] px-4 pb-10 pt-12 sm:px-10 sm:pt-20">
        <LiquidBackdrop
          tone="dark"
          intensity={60}
          className="[mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
        />
        <div className="relative mx-auto grid max-w-4xl">
          {VIEWS.map((v, i) => (
            <div
              key={v.id}
              className="lp-fade col-start-1 row-start-1 self-start rounded-xl shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_40px_120px_-30px_rgb(51_140_237/0.45)]"
              style={{ opacity: view === i ? 1 : 0, pointerEvents: view === i ? "auto" : "none" }}
              aria-hidden={view !== i}
            >
              {v.node}
            </div>
          ))}
        </div>
        <div className="relative mt-8 flex justify-center">
          <div
            role="tablist"
            aria-label="Dashboard views"
            className="flex rounded-full border border-white/25 p-1"
          >
            {VIEWS.map((v, i) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === i}
                onClick={() => setView(i)}
                className={`press rounded-full px-4 py-1.5 text-[15px] ${view === i ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const FEATURES: { title: string; body: string; art: ReactNode }[] = [
  {
    title: "Lives in your editor",
    body: "A quiet status-bar item shows today's time against your goal. Heartbeats only come from the window you're focused on, so two open editors never count the same hour twice.",
    art: <EditorMock pip={<LandingPip />} />,
  },
  {
    title: "Knows how code got written",
    body: "Typed by hand, pasted, or dropped in by an AI assistant. See the real mix of your week, not a guess.",
    art: <WritingMock />,
  },
  {
    title: "Streaks that build habits",
    body: "Set a daily goal and keep the chain going. A full year of days at a glance, merged across every machine you code on.",
    art: <HeatmapMock />,
  },
  {
    title: "Private by design",
    body: "Project, language, time and line counts. That's it. Your code and your keystrokes never leave your machine.",
    art: <PrivacyMock />,
  },
];

/** Sticky copy on the left swaps as each product card scrolls through the middle of the screen. */
function Features() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-40% 0px -40% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <section id="features" className="mx-auto max-w-[1296px] scroll-mt-16 px-6 py-24 sm:py-36">
      <h2 className="lp-h2 text-ink">
        Inside SBK CodeTracker
        <span className="lp-caret" data-done="true" />
      </h2>
      <div className="mt-16 grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,616px)] lg:gap-24">
        <div className="hidden lg:block">
          <div className="sticky top-[38vh] grid">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className="lp-fade col-start-1 row-start-1"
                style={{ opacity: active === i ? 1 : 0 }}
                aria-hidden={active !== i}
              >
                <h3 className="lp-h2 text-ink">{f.title}</h3>
                <p className="lp-lede mt-5 max-w-md">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="min-w-0 space-y-6">
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-i={i}
            >
              <div className="mb-6 lg:hidden">
                <h3 className="lp-h2 text-ink">{f.title}</h3>
                <p className="lp-lede mt-4">{f.body}</p>
              </div>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[28px] border border-line bg-surface-2 p-5 pt-28 sm:p-12 sm:pt-32">
                {f.art}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const ROLES: { title: string; caption: string; state: PipState }[] = [
  {
    title: "Full-stack developer",
    caption: "See which side of the stack your week really went to.",
    state: "typing",
  },
  {
    title: "Student",
    caption: "Streaks turn daily practice into a habit that sticks.",
    state: "celebrating",
  },
  {
    title: "Freelancer",
    caption: "Hours per project and branch, ready for the invoice.",
    state: "waving",
  },
  {
    title: "Open-source maintainer",
    caption: "Commits, reviews and debug sessions in one honest log.",
    state: "listening",
  },
];

function Developers() {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (dir: number) => {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(ROLES.length - 1, at + dir));
    const card = el.children[next] as HTMLElement | undefined;
    if (card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: "smooth" });
  };
  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const w = (el.children[0] as HTMLElement | undefined)?.offsetWidth ?? 1;
    setAt(Math.round(el.scrollLeft / (w + 24)));
  };
  return (
    <section id="developers" className="mx-auto max-w-[1296px] scroll-mt-16 px-6 pb-24 sm:pb-36">
      <div className="grid gap-8 lg:grid-cols-[1fr_400px] lg:items-end">
        <h2 className="lp-h2 text-ink">
          Built for developers
          <br />
          who ship every day
        </h2>
        <p className="lp-lede">
          Shipping a product, studying for finals or billing a client by the hour: CodeTracker keeps
          an honest record of the work, without getting in its way.
        </p>
      </div>
      <div
        ref={track}
        onScroll={onScroll}
        className="lp-track -mx-6 mt-14 flex gap-6 overflow-x-auto px-6 lg:mx-0 lg:px-0"
      >
        {ROLES.map((r) => (
          <figure key={r.title} className="w-[86%] shrink-0 lg:w-[66%]">
            <div className="relative flex aspect-[16/10] items-center justify-end overflow-hidden rounded-[28px] bg-surface-2 px-6 sm:px-16">
              <div className="dot-grid absolute inset-0 opacity-70" aria-hidden />
              <p className="lp-h2 absolute left-6 top-1/2 max-w-[9ch] -translate-y-1/2 text-ink sm:left-12 sm:text-[3.4rem]">
                {r.title}
                <span className="lp-caret" data-done="true" />
              </p>
              <div className="relative">
                <Pip state={r.state} size={220} className="calm max-sm:w-28" />
              </div>
            </div>
            <figcaption className="mt-5">
              <div className="text-[15px] font-medium text-ink">{r.title}</div>
              <div className="text-[15px] text-ink-2">{r.caption}</div>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="mt-6 flex justify-end gap-1">
        <button
          onClick={() => go(-1)}
          disabled={at === 0}
          className="lp-pill lp-pill-line size-11 justify-center p-0 disabled:opacity-35"
          aria-label="Previous"
        >
          <span className="rotate-180">
            <Arrow />
          </span>
        </button>
        <button
          onClick={() => go(1)}
          disabled={at >= ROLES.length - 1}
          className="lp-pill lp-pill-line size-11 justify-center p-0 disabled:opacity-35"
          aria-label="Next"
        >
          <Arrow />
        </button>
      </div>
    </section>
  );
}

function Paths() {
  const col = (chip: string, title: string, sub: string, cta: ReactNode) => (
    <div className="flex flex-col items-center px-6 py-20 text-center sm:py-28">
      <span className="rounded-md border border-line bg-bg px-2 py-0.5 text-[13px] text-ink-2">
        {chip}
      </span>
      <h2 className="lp-h2 mt-5 text-ink">
        {title}
        <br />
        <span className="text-ink-3">{sub}</span>
      </h2>
      <div className="mt-9">{cta}</div>
    </div>
  );
  return (
    <section className="relative border-y border-line">
      <div
        className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]"
        aria-hidden
      />
      <div className="relative mx-auto grid max-w-[1296px] md:grid-cols-2">
        {col(
          "Free",
          "For developers",
          "Start measuring today",
          <Link to="/login" className="lp-pill lp-pill-ink">
            Get started
          </Link>,
        )}
        {col(
          "VS Code · Cursor · Antigravity",
          "For your editor",
          "Install in a minute",
          <a href={EXT_URL} target="_blank" rel="noreferrer" className="lp-pill lp-pill-line">
            Install the extension <Arrow up />
          </a>,
        )}
      </div>
    </section>
  );
}

function Finale() {
  return (
    <section className="px-2 py-24 sm:px-3 sm:py-32">
      <div className="lp-inverse relative overflow-hidden rounded-[28px] bg-ink px-6 py-20 text-center text-bg sm:py-28">
        <LiquidBackdrop tone="invert" intensity={70} />
        <div className="relative flex flex-col items-center">
          <Pip state="waving" size={120} className="calm" />
          <h2 className="lp-h2 mt-6">Pip is ready when you are</h2>
          <p className="mt-4 max-w-md text-[1.05rem] leading-relaxed opacity-70">
            Sign in, paste one token into your editor, and your first minute shows up on the
            dashboard before you've finished your coffee.
          </p>
          <Link to="/login" className="lp-pill mt-9 bg-bg text-ink">
            Start tracking <Arrow />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const links: [string, [string, string, boolean?][]][] = [
    [
      "Product",
      [
        ["Dashboard", "/login"],
        ["Extension", EXT_URL, true],
        ["Features", "#features"],
      ],
    ],
    [
      "Company",
      [
        ["Privacy", "/privacy"],
        ["Sign in", "/login"],
      ],
    ],
  ];
  return (
    <footer className="mx-auto max-w-[1296px] px-6">
      <div className="grid gap-12 md:grid-cols-[1fr_auto_auto] md:gap-24">
        <p className="lp-h2 max-w-[14ch] text-[1.9rem] text-ink">
          Your coding time, measured honestly.
        </p>
        {links.map(([head, items]) => (
          <div key={head}>
            <div className="text-[15px] text-ink-3">{head}</div>
            <ul className="mt-5 space-y-3 text-[15px] text-ink">
              {items.map(([label, href, external]) => (
                <li key={label}>
                  {href.startsWith("/") ? (
                    <Link to={href} className="hover:text-accent-ink">
                      {label}
                    </Link>
                  ) : (
                    <a
                      href={href}
                      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                      className="hover:text-accent-ink"
                    >
                      {label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="lp-wordmark-wrap mt-20">
        <div className="lp-wordmark select-none whitespace-nowrap text-ink" aria-hidden>
          CodeTracker
          <span className="lp-caret" data-done="true" />
        </div>
      </div>
      <div className="mt-10 flex items-center justify-between border-t border-line py-6 text-[13px] text-ink-3">
        <span>© {new Date().getFullYear()} SBK CodeTracker</span>
        <Link to="/privacy" className="hover:text-ink">
          Privacy
        </Link>
      </div>
    </footer>
  );
}

export function Landing() {
  const { session, loading } = useAuth();
  if (!loading && session) return <Navigate to="/app" replace />;
  return (
    <div className="lp min-h-dvh overflow-x-clip bg-bg">
      <Nav />
      <main>
        <Hero />
        <Showcase />
        <Features />
        <Developers />
        <Paths />
        <Finale />
      </main>
      <Footer />
    </div>
  );
}
