"use client";

import { buttonClass } from "@/components/ui/ButtonLink";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container-site py-24 sm:py-32">
      <h1 className="max-w-2xl text-headline">Jokin meni vikaan.</h1>
      <p className="mt-6 max-w-lg text-lead text-ink-soft">Yritä hetken päästä uudelleen.</p>
      <button type="button" onClick={reset} className={buttonClass("primary", "mt-10")}>
        Yritä uudelleen
      </button>
    </div>
  );
}
