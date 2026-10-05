import Link from "next/link";
import type { ComponentProps } from "react";

type Variant = "primary" | "secondary" | "light" | "ghost-light";

const styles: Record<Variant, string> = {
  primary: "bg-pine text-paper hover:bg-pine-deep",
  secondary: "border border-pine/30 text-pine hover:border-pine hover:bg-pine hover:text-paper",
  light: "on-dark bg-paper text-pine-deep hover:bg-rose-soft",
  "ghost-light": "on-dark border border-paper/40 text-paper hover:border-paper hover:bg-paper/10",
};

export const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-[0.9375rem] font-semibold tracking-[0.01em] transition-colors duration-200";

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `${buttonBase} ${styles[variant]} ${extra}`;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}

export function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      width="18"
      height="18"
      className={`shrink-0 transition-transform duration-300 ease-out-soft ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M4 10h11M11 5.5 15.5 10 11 14.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
