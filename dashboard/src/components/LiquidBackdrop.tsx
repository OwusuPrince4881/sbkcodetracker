import { useEffect, useRef, useState } from "react";
import LiquidGrid from "./originkit/liquid-grid";

function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/** Brand colours for the grid (canvas can't read CSS variables, so these mirror index.css). */
const THEME = {
  dark: { lineColor: "rgba(255,255,255,0.13)", glowColor: "#84b9f3" }, // --accent-ink (dark)
  light: { lineColor: "rgba(23,28,40,0.16)", glowColor: "#257de0" }, // --accent (light)
};

/**
 * Originkit's Liquid Grid, tuned for SBK CodeTracker: transparent over our
 * background, brand-blue glow, follows light/dark mode. The cursor ripples the
 * dots; a click sends a bigger wave. Reduced motion → a still grid. The canvas
 * only exists while it's on screen.
 */
export function LiquidBackdrop({
  intensity = 100,
  className = "",
  tone = "auto",
}: {
  intensity?: number;
  className?: string;
  /** "auto" follows the theme; "invert" suits a panel painted in the opposite theme; "dark" is for always-black panels. */
  tone?: "auto" | "invert" | "dark";
}) {
  const host = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const dark = useMediaQuery("(prefers-color-scheme: dark)");
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e?.isIntersecting ?? false), {
      rootMargin: "120px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={host} aria-hidden className={`pointer-events-none absolute inset-0 ${className}`}>
      {inView && (
        <LiquidGrid
          mode="dots"
          background="rgba(0,0,0,0)"
          {...((tone === "dark" ? true : tone === "invert" ? !dark : dark)
            ? THEME.dark
            : THEME.light)}
          cellSize={20}
          lineWidth={1}
          radius={64}
          intensity={reduce ? 0 : intensity}
          collide
          clickRipple={!reduce}
        />
      )}
    </div>
  );
}
