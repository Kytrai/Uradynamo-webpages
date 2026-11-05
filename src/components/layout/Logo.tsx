import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";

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

/**
 * Full round logo, as in the official artwork: the mark, wordmark and motto
 * inside a metallic rose-gold ring. Size it with a width class; everything
 * inside scales with it (container query units).
 */
export function LogoSeal({
  className = "",
  motto,
  signature,
  decorative = false,
}: {
  className?: string;
  motto?: string;
  signature?: string;
  /** Hide from assistive tech when the same text is already on the page. */
  decorative?: boolean;
}) {
  return (
    <div
      aria-hidden={decorative || undefined}
      className={`@container relative aspect-square shrink-0 rounded-full bg-rose-gold p-[2.4%] shadow-[0_18px_40px_-22px_rgb(122_74_52/0.55)] ${className}`}
    >
      <div className="relative flex size-full flex-col items-center justify-center rounded-full bg-[radial-gradient(circle_at_38%_28%,#fffdf7_0%,#fbf5ea_55%,#f3e8d8_100%)] text-center">
        <span aria-hidden="true" className="pointer-events-none absolute inset-[2.6%] rounded-full border border-rose/45" />
        <BrandMark
          className={`h-auto ${signature ? "-mt-[2cqw] w-[30%]" : "-mt-[3cqw] w-[36%]"}`}
          knockout="#fbf5ea"
        />
        <span className="mt-[1.5cqw] font-display text-[length:13.5cqw] font-semibold leading-none tracking-[-0.02em] text-pine">
          UraDynamo
        </span>
        <Tagline motto={motto} className="mt-[3cqw] text-[length:3.1cqw] tracking-[0.16em]" />
        {signature && (
          <span className="script mt-[3.5cqw] max-w-[66%] text-[length:7.2cqw] leading-[1.05] text-pine">{signature}</span>
        )}
      </div>
    </div>
  );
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
