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
export function LogoStacked({
  className = "",
  knockout,
  motto,
}: {
  className?: string;
  knockout?: string;
  motto?: string;
}) {
  return (
    <div className={`inline-flex flex-col items-center text-center ${className}`}>
      <BrandMark className="h-20 w-auto" knockout={knockout} />
      <span className="mt-1 font-display text-[2.125rem] font-semibold leading-none tracking-[-0.02em] text-pine">
        UraDynamo
      </span>
      <Tagline className="mt-2.5" motto={motto} />
    </div>
  );
}

/** Motto with rose bullets, e.g. "Liikettä • osaamista • tulevaisuutta". */
export function Tagline({ className = "", motto = "Liikettä • osaamista • tulevaisuutta" }: { className?: string; motto?: string }) {
  const parts = motto.split("•").map((p) => p.trim()).filter(Boolean);
  return (
    <span className={`text-[0.625rem] font-medium uppercase tracking-[0.24em] text-ink ${className}`}>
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
