/** Decorative rose-gold crescent, echoing the logo. */
export function Crescent({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 400 400" className={className} fill="none">
      <defs>
        <linearGradient id="crescent-deco" x1="0.3" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#ddb3a5" />
          <stop offset="0.55" stopColor="#be8c7e" />
          <stop offset="1" stopColor="#ddb3a5" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <path d="M120 22A190 190 0 1 1 112 382A178 178 0 1 0 120 22Z" fill="url(#crescent-deco)" />
    </svg>
  );
}
