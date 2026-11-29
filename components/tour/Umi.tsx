import type { CSSProperties } from "react";
import "./tour.css";

/**
 * Umi (우미, "grace"): the atelier's little guide. A champagne drop with a
 * wisp of breath on top. It floats, breathes, blinks, looks where it points
 * (--lx/--ly, in px) and chatters while it talks. Decorative: always aria-hidden.
 */
export function Umi({
  size = 56,
  talking = false,
  still = false,
  look = { x: 0, y: 0 },
  className = "",
}: {
  size?: number;
  talking?: boolean;
  /** no idle floating, breathing or blinking (small Umis in a busy screen) */
  still?: boolean;
  look?: { x: number; y: number };
  className?: string;
}) {
  return (
    <span
      className={`umi${talking ? " is-talking" : ""}${still ? " is-still" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--lx": `${look.x}px`, "--ly": `${look.y}px`, width: size, height: size } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 72" width={size} height={size * 1.125}>
        <defs>
          <radialGradient id="umi-body" cx="38%" cy="34%" r="70%">
            <stop offset="0" stopColor="#f8e7c2" />
            <stop offset="0.55" stopColor="#e2c48d" />
            <stop offset="1" stopColor="#b98a46" />
          </radialGradient>
        </defs>
        <ellipse className="umi-shadow" cx="32" cy="69" rx="15" ry="2.6" />
        <g className="umi-float">
          <path className="umi-wisp" d="M32 13c-2.5-4.5 1-8.5 4.6-7.2 2.6 1-.2 4.4-2.4 2.6" />
          <g className="umi-body">
            <path
              d="M32 12c12.6 0 23 12.5 23 27.5C55 54 45 63 32 63S9 54 9 39.5C9 24.5 19.4 12 32 12Z"
              fill="url(#umi-body)"
            />
            <ellipse
              cx="23"
              cy="25"
              rx="5"
              ry="3"
              fill="#fffaf0"
              opacity="0.55"
              transform="rotate(-28 23 25)"
            />
            <g className="umi-face">
              <g className="umi-eyes">
                <ellipse cx="25" cy="39" rx="2.6" ry="3.4" fill="#1a1715" />
                <ellipse cx="39" cy="39" rx="2.6" ry="3.4" fill="#1a1715" />
                <circle cx="26" cy="37.8" r="0.9" fill="#fff" />
                <circle cx="40" cy="37.8" r="0.9" fill="#fff" />
              </g>
              <ellipse cx="19.5" cy="46" rx="3.4" ry="2" fill="#e59a8a" opacity="0.45" />
              <ellipse cx="44.5" cy="46" rx="3.4" ry="2" fill="#e59a8a" opacity="0.45" />
              <path className="umi-smile" d="M28.6 46.2q3.4 3.4 6.8 0" />
              <ellipse className="umi-mouth" cx="32" cy="47.4" rx="2.4" ry="2" fill="#3a2a1c" />
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
