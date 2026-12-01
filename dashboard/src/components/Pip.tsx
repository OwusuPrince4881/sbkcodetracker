import { useEffect, useId, useState } from "react";
import "./pip.css";

export type PipState = "idle" | "waving" | "typing" | "listening" | "sleeping" | "celebrating";

const LABELS: Record<PipState, string> = {
  idle: "Pip, the SBK CodeTracker mascot",
  waving: "Pip waving hello",
  typing: "Pip typing code",
  listening: "Pip waiting and listening",
  sleeping: "Pip asleep",
  celebrating: "Pip jumping with joy",
};

export function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce;
}

/**
 * Pip: an I-beam text cursor that came alive. Hand-drawn look = thick ink
 * outline + a turbulence "line boil" (seed stepped ~7 fps, like frame-by-frame
 * animation). Original artwork for SBK CodeTracker.
 */
export function Pip({
  state = "idle",
  size = 160,
  className = "",
}: {
  state?: PipState;
  size?: number;
  className?: string;
}) {
  const reduce = usePrefersReducedMotion();
  const id = useId().replace(/:/g, "");
  const ink = "var(--pip-line)"; // outlines: dark on light themes, cream "sticker" line on dark
  const body = "var(--accent)";

  return (
    <svg
      className={`pip ${className}`}
      data-state={state}
      viewBox="0 0 200 220"
      width={size}
      height={(size * 220) / 200}
      role="img"
      aria-label={LABELS[state]}
    >
      <defs>
        <filter id={`boil-${id}`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="1"
            seed="1"
            result="noise"
          >
            {!reduce && (
              <animate
                attributeName="seed"
                values="1;2;3;4"
                dur="0.56s"
                calcMode="discrete"
                repeatCount="indefinite"
              />
            )}
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="2.4"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>

      <ellipse className="shadow" cx="100" cy="206" rx="46" ry="7" fill="#000" opacity="0.18" />

      <g className="body" filter={`url(#boil-${id})`}>
        {/* legs + shoes */}
        <path
          d="M88 178 L88 194 M112 178 L112 194"
          stroke={ink}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <ellipse cx="84" cy="198" rx="11" ry="6.5" fill="#ff6f4b" stroke={ink} strokeWidth="5" />
        <ellipse cx="116" cy="198" rx="11" ry="6.5" fill="#ff6f4b" stroke={ink} strokeWidth="5" />

        {/* arms (pivot at the shoulders) */}
        <g className="arm-l">
          <path
            d="M67 118 C54 122 48 132 50 143"
            fill="none"
            stroke={ink}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="50" cy="146" r="6" fill="#fffdf5" stroke={ink} strokeWidth="4.5" />
        </g>
        <g className="arm-r">
          <path
            d="M133 118 C146 122 152 132 150 143"
            fill="none"
            stroke={ink}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="150" cy="146" r="6" fill="#fffdf5" stroke={ink} strokeWidth="4.5" />
        </g>

        {/* the I-beam: stem + top and bottom serifs */}
        <path
          d="M88 34 C72 34 66 40 66 56 L67 150 C67 164 74 171 88 171 L112 171 C126 171 133 164 133 150 L134 56 C134 41 127 34 112 34 Z"
          fill={body}
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M58 29 C58 21 63 19 100 20 C137 19 142 21 142 29 C142 37 137 38 100 37 C63 38 58 37 58 29 Z"
          fill={body}
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M58 172 C58 165 63 163 100 164 C137 163 142 165 142 172 C142 180 137 181 100 180 C63 181 58 180 58 172 Z"
          fill={body}
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M77 52 L77 90"
          stroke="#fff"
          strokeOpacity="0.4"
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* face */}
        <g className="eyes-open">
          <ellipse cx="86" cy="84" rx="13" ry="16" fill="#fffdf5" stroke={ink} strokeWidth="5" />
          <ellipse cx="114" cy="84" rx="13" ry="16" fill="#fffdf5" stroke={ink} strokeWidth="5" />
          <g className="pupils">
            <circle cx="88" cy="88" r="6.5" fill="var(--pip-ink)" />
            <circle cx="116" cy="88" r="6.5" fill="var(--pip-ink)" />
            <circle cx="90.5" cy="85" r="2.2" fill="#fff" />
            <circle cx="118.5" cy="85" r="2.2" fill="#fff" />
          </g>
        </g>
        <g className="eyes-sleep" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round">
          <path d="M75 86 Q86 95 97 86" />
          <path d="M103 86 Q114 95 125 86" />
        </g>
        <g className="eyes-happy" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round">
          <path d="M75 90 Q86 77 97 90" />
          <path d="M103 90 Q114 77 125 90" />
        </g>
        <ellipse cx="77" cy="104" rx="7" ry="4.5" fill="#ff8fb1" />
        <ellipse cx="123" cy="104" rx="7" ry="4.5" fill="#ff8fb1" />
        <path
          className="mouth-smile"
          d="M92 109 Q100 117 108 109"
          fill="none"
          stroke={ink}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          className="mouth-open"
          d="M90 107 Q100 128 110 107 Z"
          fill="#3a1d27"
          stroke={ink}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <circle
          className="mouth-o"
          cx="100"
          cy="112"
          r="3.6"
          fill="none"
          stroke={ink}
          strokeWidth="4"
        />
      </g>

      {/* effects (outside the boil filter so text stays crisp) */}
      <g
        className="fx fx-typing"
        fontFamily="var(--font-mono)"
        fontWeight="700"
        fontSize="15"
        fill="var(--accent)"
      >
        <text className="glyph" style={{ ["--d" as string]: 0 }} x="24" y="70">
          {"{ }"}
        </text>
        <text className="glyph" style={{ ["--d" as string]: 1 }} x="150" y="58">
          {"</>"}
        </text>
        <text className="glyph" style={{ ["--d" as string]: 2 }} x="34" y="30">
          {"=>"}
        </text>
        <text className="glyph" style={{ ["--d" as string]: 3 }} x="160" y="96">
          ;
        </text>
      </g>
      <g className="fx fx-listening" fill="var(--text-secondary)">
        <circle className="dot" style={{ ["--d" as string]: 0 }} cx="150" cy="22" r="4" />
        <circle className="dot" style={{ ["--d" as string]: 1 }} cx="162" cy="22" r="4" />
        <circle className="dot" style={{ ["--d" as string]: 2 }} cx="174" cy="22" r="4" />
      </g>
      <g
        className="fx fx-sleeping"
        fontFamily="var(--font-sans)"
        fontWeight="800"
        fill="var(--text-secondary)"
      >
        <text className="z" style={{ ["--d" as string]: 0 }} x="140" y="44" fontSize="14">
          z
        </text>
        <text className="z" style={{ ["--d" as string]: 1 }} x="140" y="44" fontSize="18">
          z
        </text>
        <text className="z" style={{ ["--d" as string]: 2 }} x="140" y="44" fontSize="22">
          Z
        </text>
      </g>
      <g className="fx fx-celebrating" stroke={ink} strokeWidth="3" strokeLinejoin="round">
        {[
          [34, 44, "#f2a600"],
          [166, 50, "#ee7fac"],
          [24, 118, "#00b894"],
          [176, 124, "#f2a600"],
        ].map(([x, y, c], i) => (
          <path
            key={i}
            className="sparkle"
            style={{ ["--d" as string]: i }}
            fill={c as string}
            d={`M${x} ${Number(y) - 10} Q${Number(x) + 2} ${Number(y) - 2} ${Number(x) + 10} ${y} Q${Number(x) + 2} ${Number(y) + 2} ${x} ${Number(y) + 10} Q${Number(x) - 2} ${Number(y) + 2} ${Number(x) - 10} ${y} Q${Number(x) - 2} ${Number(y) - 2} ${x} ${Number(y) - 10} Z`}
          />
        ))}
      </g>
    </svg>
  );
}
