import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

/** `i` staggers the entrance (40 ms per step) when a page first renders. */
export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
  i = 0,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  i?: number;
}) {
  return (
    <section
      className={`enter lift rounded-lg border border-line bg-surface p-5 ${className}`}
      style={{ "--i": i } as CSSProperties}
    >
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[13px] font-medium tracking-tight text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  sub,
  i = 0,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  i?: number;
}) {
  return (
    <div
      className="enter lift rounded-lg border border-line bg-surface px-5 py-4"
      style={{ "--i": i } as CSSProperties}
    >
      <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-3">{label}</div>
      <div className="num mt-2 text-[26px] font-medium leading-none text-ink">{value}</div>
      {sub && <div className="mt-2 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_0_0_1px_var(--accent)] hover:brightness-110",
  secondary: "border border-line-strong bg-surface-2 text-ink hover:bg-surface-3",
  danger: "border border-critical/40 text-critical hover:bg-critical/10",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
};

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`press inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface-2 px-1 font-mono text-[10px] text-ink-2">
      {children}
    </kbd>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "good" | "critical";
}) {
  const tones = {
    neutral: "border-line-strong text-ink-2",
    accent: "border-accent/40 bg-accent-soft text-accent-ink",
    good: "border-good/40 text-good",
    critical: "border-critical/40 text-critical",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Empty({ children, art }: { children: ReactNode; art?: ReactNode }) {
  return (
    <div className="flex min-h-24 flex-col items-center justify-center gap-2 py-2 text-center text-sm text-ink-3">
      {art}
      <div>{children}</div>
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div
      role="alert"
      className="enter rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-sm text-critical"
    >
      {error instanceof Error ? error.message : String(error)}
    </div>
  );
}

export function Skeleton({ className = "h-24" }: { className?: string }) {
  return <div aria-hidden className={`shimmer rounded-lg ${className}`} />;
}

/** Progress toward a target; the label carries the meaning, not just color. */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const done = max > 0 && value >= max;
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* scaleX instead of width: compositor-only, transitions when the value changes */}
      <div
        className="h-full w-full origin-left rounded-full"
        style={{
          transform: `scaleX(${pct / 100})`,
          transition: "transform 600ms var(--ease-out)",
          background: done ? "var(--good)" : "var(--accent)",
        }}
      />
    </div>
  );
}

export function Toggle({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-md border border-line bg-surface-2 p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`press rounded-[5px] px-2.5 py-1 text-xs font-medium ${
            value === o.id ? "bg-surface-3 text-ink shadow-sm" : "text-ink-2 hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
