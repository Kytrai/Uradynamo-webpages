import Link from "next/link";
import { useId } from "react";
import { BrandMark, MARK_CRESCENT, MARK_FIGURE, MARK_VIEWBOX } from "@/components/brand/BrandMark";

// Width and height of MARK_VIEWBOX ("70 70 850 895").
const MARK_VIEWBOX_W = 850;
const MARK_VIEWBOX_H = 895;

/** Horizontal logo for the header: mark + wordmark. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2 ${className}`} aria-label="UraDynamo – etusivu">
      <BrandMark className="h-10 w-auto shrink-0 lg:h-11" />
      <span className="font-display text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-pine lg:text-[1.625rem]">
        UraDynamo
      </span>
    </Link>
  );
}

const SEAL_GREEN = "#1e3928";
const SEAL_ROSE = "#be8163";
const SEAL_PAPER = "#fcf8f0";

/** Splits "a • b • c" / "a | b | c" into parts. */
const splitParts = (text: string, sep: string) =>
  text.split(sep).map((p) => p.trim()).filter(Boolean);

/**
 * Full round logo, drawn after the official artwork: a thin, glossy
 * rose-gold ring around the mark, wordmark, motto, a hairline divider, the
 * three pillars and the handwritten line.
 *
 * One SVG (1000 × 1000 units) so the whole seal scales as a unit. Every text
 * line has a fixed `textLength`, so no line can ever run over the ring, at
 * any size and whatever the browser's minimum font size.
 *
 * `compact` drops the pillars and the handwritten line (for small sizes).
 */
export function LogoSeal({
  className = "",
  motto = "Liikettä • osaamista • tulevaisuutta",
  pillars = "Terveys | Hyvinvointi | Kehitys",
  signature,
  compact = false,
  decorative = false,
}: {
  className?: string;
  motto?: string;
  pillars?: string;
  signature?: string;
  compact?: boolean;
  /** Hide from assistive tech when the same text is already on the page. */
  decorative?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const mottoParts = splitParts(motto, "•");
  const pillarParts = splitParts(pillars, "|");
  const showSignature = !compact && Boolean(signature);
  const sig = signature ? signatureLines(signature) : [];

  // Vertical layout (baselines), measured from the reference artwork.
  const L = compact
    ? { markY: 118, markW: 430, word: 690, motto: 778, divider: 818 }
    : { markY: 98, markW: 372, word: 606, motto: 693, divider: 728 };

  const label = [
    "UraDynamo",
    mottoParts.join(", "),
    compact ? "" : pillarParts.join(", "),
    showSignature ? signature : "",
  ]
    .filter(Boolean)
    .join(". ");

  const markH = (L.markW * MARK_VIEWBOX_H) / MARK_VIEWBOX_W;

  return (
    <svg
      viewBox="0 0 1000 1000"
      className={`block aspect-square h-auto shrink-0 drop-shadow-[0_14px_22px_rgb(122_74_52/0.22)] ${className}`}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : label}
    >
      <defs>
        {/* Polished rose gold: dark copper bands broken by bright highlights. */}
        <linearGradient id={`ring-${id}`} x1="0.08" y1="0" x2="0.92" y2="1">
          <stop offset="0" stopColor="#b8724f" />
          <stop offset="0.1" stopColor="#d79a78" />
          <stop offset="0.16" stopColor="#fff4ec" />
          <stop offset="0.22" stopColor="#d08f6d" />
          <stop offset="0.34" stopColor="#ad6a4b" />
          <stop offset="0.45" stopColor="#e6b79c" />
          <stop offset="0.5" stopColor="#fbe6d8" />
          <stop offset="0.56" stopColor="#c98666" />
          <stop offset="0.68" stopColor="#a8664a" />
          <stop offset="0.79" stopColor="#d9a183" />
          <stop offset="0.85" stopColor="#fff2e8" />
          <stop offset="0.91" stopColor="#c7815f" />
          <stop offset="1" stopColor="#99583c" />
        </linearGradient>
        <linearGradient id={`edge-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b97a5c" />
          <stop offset="0.5" stopColor="#8f543b" />
          <stop offset="1" stopColor="#b97a5c" />
        </linearGradient>
        <linearGradient id={`crescent-${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#d9a589" />
          <stop offset="0.3" stopColor="#f6dccb" />
          <stop offset="0.55" stopColor="#c48466" />
          <stop offset="0.8" stopColor="#e7bca4" />
          <stop offset="1" stopColor="#a7664a" />
        </linearGradient>
        <radialGradient id={`paper-${id}`} cx="0.42" cy="0.36" r="0.7">
          <stop offset="0" stopColor="#fffdf8" />
          <stop offset="0.65" stopColor={SEAL_PAPER} />
          <stop offset="1" stopColor="#f3e9da" />
        </radialGradient>
        <linearGradient id={`divider-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={SEAL_ROSE} stopOpacity="0" />
          <stop offset="0.5" stopColor={SEAL_ROSE} />
          <stop offset="1" stopColor={SEAL_ROSE} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`sheen-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`inner-${id}`}>
          <circle cx="500" cy="500" r="472" />
        </clipPath>
      </defs>

      {/* Cream face with soft diagonal light streaks, as in the artwork. */}
      <circle cx="500" cy="500" r="476" fill={`url(#paper-${id})`} />
      <g clipPath={`url(#inner-${id})`} transform="rotate(-32 500 500)">
        <rect x="120" y="-100" width="90" height="1200" fill={`url(#sheen-${id})`} />
        <rect x="560" y="-100" width="150" height="1200" fill={`url(#sheen-${id})`} opacity="0.7" />
        <rect x="790" y="-100" width="60" height="1200" fill={`url(#sheen-${id})`} />
      </g>

      {/* Thin metallic ring with crisp darker edges. */}
      <circle cx="500" cy="500" r="484" fill="none" stroke={`url(#ring-${id})`} strokeWidth="20" />
      <circle cx="500" cy="500" r="493.5" fill="none" stroke={`url(#edge-${id})`} strokeWidth="1.6" />
      <circle cx="500" cy="500" r="474.5" fill="none" stroke={`url(#edge-${id})`} strokeWidth="1.6" />

      {/* Mark: crescent and leaping figure. */}
      <svg
        x={500 - L.markW / 2 + L.markW * 0.04}
        y={L.markY}
        width={L.markW}
        height={markH}
        viewBox={MARK_VIEWBOX}
        overflow="visible"
      >
        <path fill={`url(#crescent-${id})`} d={MARK_CRESCENT} />
        <path
          fill={SEAL_GREEN}
          stroke={SEAL_PAPER}
          strokeWidth="14"
          strokeLinejoin="round"
          paintOrder="stroke"
          d={MARK_FIGURE}
        />
      </svg>

      {/* Wordmark */}
      <text
        x="500"
        y={L.word}
        textAnchor="middle"
        textLength={compact ? 780 : 760}
        lengthAdjust="spacingAndGlyphs"
        fill={SEAL_GREEN}
        style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 158 }}
      >
        UraDynamo
      </text>

      {/* Motto with rose-gold bullets */}
      <text
        x="500"
        y={L.motto}
        textAnchor="middle"
        textLength={compact ? 660 : 690}
        lengthAdjust="spacing"
        fill="#2b3a31"
        style={{ fontFamily: "var(--font-sans)", fontWeight: 500, fontSize: compact ? 29 : 32 }}
      >
        {mottoParts.map((part, i) => (
          <tspan key={`${part}-${i}`}>
            {i > 0 && <tspan fill={SEAL_ROSE}>{"  •  "}</tspan>}
            {part.toUpperCase()}
          </tspan>
        ))}
      </text>

      {/* Hairline divider */}
      <rect x="320" y={L.divider} width="360" height="2.4" fill={`url(#divider-${id})`} />

      {!compact && (
        <text
          x="500"
          y="782"
          textAnchor="middle"
          textLength="520"
          lengthAdjust="spacing"
          fill="#2b3a31"
          style={{ fontFamily: "var(--font-sans)", fontWeight: 500, fontSize: 25 }}
        >
          {pillarParts.map((part, i) => (
            <tspan key={`${part}-${i}`}>
              {i > 0 && <tspan fill={SEAL_ROSE}>{"   |   "}</tspan>}
              {part.toUpperCase()}
            </tspan>
          ))}
        </text>
      )}

      {showSignature &&
        sig.map((line, i) => (
          <text
            key={line}
            x="500"
            y={i === 0 ? 852 : 900}
            textAnchor="middle"
            fill={SEAL_GREEN}
            {...(i === 0 ? { textLength: 470, lengthAdjust: "spacingAndGlyphs" as const } : {})}
            style={{ fontFamily: "var(--font-script)", fontSize: 64 }}
          >
            {line}
          </text>
        ))}
    </svg>
  );
}

/** Breaks the handwritten line in two before its last word, as in the artwork. */
function signatureLines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return [text];
  return [words.slice(0, -1).join(" "), words[words.length - 1]];
}

/** Motto with rose bullets, e.g. "Liikettä • osaamista • tulevaisuutta". */
export function Tagline({
  className = "text-[0.625rem] tracking-[0.24em]",
  motto = "Liikettä • osaamista • tulevaisuutta",
}: {
  /** Size and letter-spacing classes (replace the defaults). */
  className?: string;
  motto?: string;
}) {
  const parts = motto.split("•").map((p) => p.trim()).filter(Boolean);
  return (
    <span className={`font-medium uppercase text-ink ${className}`}>
      {parts.map((part, i) => (
        <span key={`${part}-${i}`}>
          {i > 0 && (
            <>
              {" "}
              <span className="text-rose" aria-hidden="true">•</span>
              <span className="sr-only">,</span>{" "}
            </>
          )}
          {part}
        </span>
      ))}
    </span>
  );
}
