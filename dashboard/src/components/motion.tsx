import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefersReducedMotion } from "./Pip";

/**
 * Tweens a number only when it CHANGES (state indication). The first render
 * shows the real value immediately — no count-up delaying data you read daily.
 */
export function AnimatedValue({
  value,
  format,
}: {
  value: number;
  format: (n: number) => ReactNode;
}) {
  const reduce = usePrefersReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    const dur = 320;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 4); // ease-out (quart)
      setShown(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

const CONFETTI_COLORS = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
  "var(--series-7)",
];

/**
 * One-shot celebration burst (rare / first-time moments only). Pieces are
 * animated with WAAPI on transform + opacity, then removed. Skipped entirely
 * for reduced-motion users.
 */
export function Confetti({ fire, pieces = 48 }: { fire: number; pieces?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  useEffect(() => {
    const el = host.current;
    if (!fire || !el || reduce) return;
    const nodes: HTMLSpanElement[] = [];
    for (let i = 0; i < pieces; i++) {
      const n = document.createElement("span");
      const w = 6 + Math.random() * 6;
      n.style.cssText = `position:absolute;left:50%;top:40%;width:${w}px;height:${w * (Math.random() < 0.5 ? 0.45 : 1)}px;border-radius:${Math.random() < 0.3 ? "50%" : "2px"};background:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]};pointer-events:none;will-change:transform,opacity`;
      el.appendChild(n);
      nodes.push(n);
      const angle = (Math.PI * 2 * i) / pieces + Math.random() * 0.5;
      const dist = 120 + Math.random() * 180;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist * 0.7 - 80;
      const spin = (Math.random() - 0.5) * 720;
      n.animate(
        [
          { transform: "translate(-50%, -50%) rotate(0deg) scale(0.9)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin / 2}deg) scale(1)`,
            opacity: 1,
            offset: 0.45,
          },
          {
            transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 220}px)) rotate(${spin}deg) scale(0.9)`,
            opacity: 0,
          },
        ],
        {
          duration: 1500 + Math.random() * 700,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "forwards",
        },
      );
    }
    const t = setTimeout(() => nodes.forEach((n) => n.remove()), 2400);
    return () => {
      clearTimeout(t);
      nodes.forEach((n) => n.remove());
    };
  }, [fire, pieces, reduce]);
  return (
    <div
      ref={host}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    />
  );
}

/** Thin indeterminate line shown while data is (re)loading — Supabase's line-loading pattern. */
export function ProgressLine({ active }: { active: boolean }) {
  return (
    <div
      aria-hidden
      className="progress-line pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] overflow-hidden transition-opacity duration-300"
      style={{ opacity: active ? 1 : 0 }}
    >
      <span />
    </div>
  );
}
