/** Decorative rose-gold crescent, echoing the logo. */
export function Crescent({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 400 400" className={className} fill="none">
      <defs>
        <linearGradient id="crescent-deco" x1="0.21" y1="0.09" x2="0.79" y2="0.91">
          <stop offset="0" stopColor="#e8d5c4" />
          <stop offset="0.25" stopColor="#d4b5a0" />
          <stop offset="0.55" stopColor="#be8163" />
          <stop offset="1" stopColor="#a7664a" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <path d="M120 22A190 190 0 1 1 112 382A178 178 0 1 0 120 22Z" fill="url(#crescent-deco)" />
    </svg>
  );
}
