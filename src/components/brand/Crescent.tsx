/** Decorative rose-gold crescent, echoing the logo (polished, with highlights). */
export function Crescent({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 400 400" className={className} fill="none">
      <defs>
        <linearGradient id="crescent-deco" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#e3b9a1" />
          <stop offset="0.28" stopColor="#fbeadf" />
          <stop offset="0.5" stopColor="#c48466" />
          <stop offset="0.72" stopColor="#ecc6b0" />
          <stop offset="1" stopColor="#a7664a" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <path d="M120 22A190 190 0 1 1 112 382A178 178 0 1 0 120 22Z" fill="url(#crescent-deco)" />
    </svg>
  );
}
