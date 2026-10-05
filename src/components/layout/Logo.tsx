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

/** Stacked logo with the brand tagline, as in the official artwork. */
export function LogoStacked({ className = "", knockout }: { className?: string; knockout?: string }) {
  return (
    <div className={`inline-flex flex-col items-center text-center ${className}`}>
      <BrandMark className="h-20 w-auto" knockout={knockout} />
      <span className="mt-1 font-display text-[2.125rem] font-semibold leading-none tracking-[-0.02em] text-pine">
        UraDynamo
      </span>
      <Tagline className="mt-2.5" />
    </div>
  );
}

export function Tagline({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[0.625rem] font-medium uppercase tracking-[0.24em] text-ink ${className}`}>
      Liikettä <span className="text-rose" aria-hidden="true">•</span>
      <span className="sr-only">,</span> Osaamista <span className="text-rose" aria-hidden="true">•</span>
      <span className="sr-only">,</span> Tulevaisuutta
    </span>
  );
}
