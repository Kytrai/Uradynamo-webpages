"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { SiteNavigation } from "@/lib/cms/navigation";
import { InstagramIcon } from "@/components/brand/InstagramIcon";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Logo } from "./Logo";

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export function SiteHeader({ instagram, nav }: { instagram?: string | null; nav: SiteNavigation }) {
  const { serviceNav, headerNav, labels } = nav;
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const servicesRef = useRef<HTMLLIElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const servicesId = useId();
  const menuId = useId();

  // Close menus on navigation (render-time state reset, no effect needed).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
    setServicesOpen(false);
  }

  // Desktop dropdown: close on outside click or Escape.
  useEffect(() => {
    if (!servicesOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!servicesRef.current?.contains(e.target as Node)) setServicesOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setServicesOpen(false);
        servicesRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [servicesOpen]);

  // Mobile menu: lock page scroll and close on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const servicesActive = serviceNav.some((l) => isActive(pathname, l.href)) || isActive(pathname, "/palvelut");

  return (
    <header className="sticky top-0 z-40">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Siirry sisältöön
      </a>
      {/* The blur lives on this inner bar: backdrop-filter on the header itself
          would trap the fixed-position mobile menu inside the header box. */}
      <div className="border-b border-line/70 bg-paper/90 backdrop-blur-md supports-[backdrop-filter]:bg-paper/80">
      <div className="container-site flex h-16 items-center justify-between gap-3 sm:gap-6 lg:h-20">
        <Logo />

        {/* Desktop navigation */}
        <nav aria-label="Päävalikko" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            <li ref={servicesRef} className="relative">
              <button
                type="button"
                aria-expanded={servicesOpen}
                aria-controls={servicesId}
                onClick={() => setServicesOpen((o) => !o)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.975rem] transition-colors hover:text-pine ${servicesActive ? "text-pine" : ""}`}
              >
                {labels.services}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 12 12"
                  width="11"
                  height="11"
                  className={`transition-transform duration-200 ${servicesOpen ? "rotate-180" : ""}`}
                >
                  <path d="M2 4.5 6 8l4-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
              <div
                id={servicesId}
                hidden={!servicesOpen}
                className="absolute left-0 top-full mt-3 w-80 rounded-2xl border border-line bg-paper p-2 shadow-[0_24px_48px_-24px_rgba(22,24,26,0.25)]"
              >
                <ul>
                  {serviceNav.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        aria-current={isActive(pathname, link.href) ? "page" : undefined}
                        className="block rounded-xl px-4 py-3 text-[0.975rem] transition-colors hover:bg-paper-deep aria-[current=page]:text-pine"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                  <li className="mt-1 border-t border-line pt-1">
                    <Link
                      href="/palvelut"
                      aria-current={isActive(pathname, "/palvelut") ? "page" : undefined}
                      className="block rounded-xl px-4 py-3 text-[0.975rem] font-semibold text-pine transition-colors hover:bg-paper-deep"
                    >
                      {labels.allServices}
                    </Link>
                  </li>
                </ul>
              </div>
            </li>
            {headerNav.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  className="inline-flex min-h-11 items-center rounded-full px-4 text-[0.975rem] transition-colors hover:text-pine aria-[current=page]:text-pine"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          {instagram && (
            <a
              href={instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="UraDynamo Instagramissa (avautuu uuteen välilehteen)"
              title="UraDynamo Instagramissa"
              className="inline-flex size-11 items-center justify-center rounded-full transition-[background-color,transform] hover:scale-105 hover:bg-paper-deep max-[379px]:hidden"
            >
              <InstagramIcon className="size-6" />
            </a>
          )}
          <Link href="/ajanvaraus" className={buttonClass("primary", "min-h-11 max-sm:hidden")}>
            {labels.book}
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex min-h-11 items-center gap-2.5 rounded-full px-3 text-[0.975rem] font-medium lg:hidden"
          >
            <span>{menuOpen ? "Sulje" : "Valikko"}</span>
            <span aria-hidden="true" className="relative block h-3 w-5">
              <span
                className={`absolute left-0 h-[1.5px] w-5 bg-current transition-transform duration-300 ${menuOpen ? "top-1.5 rotate-45" : "top-0"}`}
              />
              <span
                className={`absolute left-0 h-[1.5px] w-5 bg-current transition-transform duration-300 ${menuOpen ? "top-1.5 -rotate-45" : "top-3"}`}
              />
            </span>
          </button>
        </div>
      </div>
      </div>

      {/* Mobile navigation */}
      <div
        id={menuId}
        hidden={!menuOpen}
        className="fixed inset-x-0 bottom-0 top-16 overflow-y-auto bg-paper lg:hidden"
      >
        <nav aria-label="Mobiilivalikko" className="container-site flex min-h-full flex-col pb-10 pt-6">
          {/* From sm up the header shows "Varaa aika"; below it the button leads the menu. */}
          <Link href="/ajanvaraus" className={buttonClass("primary", "mb-8 w-full sm:hidden")}>
            {labels.book}
          </Link>
          <p className="eyebrow mb-2">{labels.services}</p>
          <ul className="mb-8 border-t border-line">
            {serviceNav.map((link) => (
              <li key={link.href} className="border-b border-line">
                <Link
                  href={link.href}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  className="flex min-h-14 items-center text-[1.375rem] tracking-[-0.02em] aria-[current=page]:text-pine"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className="border-b border-line">
              <Link
                href="/palvelut"
                aria-current={isActive(pathname, "/palvelut") ? "page" : undefined}
                className="flex min-h-14 items-center text-[1.125rem] font-semibold text-pine"
              >
                {labels.allServices}
              </Link>
            </li>
          </ul>
          <ul className="mb-10 space-y-1">
            {headerNav.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  className="flex min-h-12 items-center text-lg aria-[current=page]:text-pine"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          {instagram && (
            <a
              href={instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-auto flex min-h-14 items-center gap-3 border-y border-line text-lg"
            >
              <InstagramIcon className="size-7" />
              Seuraa meitä Instagramissa
              <span className="sr-only"> (avautuu uuteen välilehteen)</span>
            </a>
          )}
        </nav>
      </div>
    </header>
  );
}
