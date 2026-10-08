import { useId } from "react";

/** Instagram glyph in the platform's own gradient. Decorative: label the link instead. */
export function InstagramIcon({ className = "" }: { className?: string }) {
  const gradientId = useId();
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className={className}>
      <defs>
        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="4" y1="23" x2="20" y2="1">
          <stop offset="0" stopColor="#fdc830" />
          <stop offset="0.3" stopColor="#f77737" />
          <stop offset="0.55" stopColor="#e1306c" />
          <stop offset="0.8" stopColor="#c13584" />
          <stop offset="1" stopColor="#833ab4" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#${gradientId})`} strokeWidth="2">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.25" />
      </g>
      <circle cx="17.4" cy="6.6" r="1.25" fill={`url(#${gradientId})`} />
    </svg>
  );
}
