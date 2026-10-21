"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { adminBackTarget, adminNav } from "./nav";
import { BackLink } from "./ui";
import { adminApi } from "@/lib/cloudflare/client";
import { PublicationStatus } from './PublicationStatus';

/** `restricted`: only the account page and sign-out (while a password change is required). */
export function AdminShell({ email, restricted = false, children }: { email: string; restricted?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  const nav = (
    <nav aria-label="Ylläpidon valikko" className="space-y-6">
      {restricted && (
        <p className="rounded-xl bg-rose-soft px-3 py-2 text-sm">Vaihda salasana, niin muu ylläpito avautuu.</p>
      )}
      {(restricted ? [] : adminNav).map((group) => (
        <div key={group.title || "root"}>
          {group.title && <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-rose-text">{group.title}</p>}
          <ul className="space-y-0.5">
            {group.links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={isActive(l.href) ? "page" : undefined}
                  className="flex min-h-11 items-center rounded-xl px-3 text-[0.95rem] hover:bg-paper-deep aria-[current=page]:bg-pine aria-[current=page]:text-paper"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="border-t border-line pt-4">
        <p className="truncate px-3 text-sm text-ink-soft" title={email}>
          {email}
        </p>
        <Link
          href="/admin/tili"
          aria-current={pathname === "/admin/tili" ? "page" : undefined}
          className="mt-2 flex min-h-11 items-center rounded-xl px-3 text-[0.95rem] hover:bg-paper-deep aria-[current=page]:bg-pine aria-[current=page]:text-paper"
        >
          Oma tili (sähköposti ja salasana)
        </Link>
        <form onSubmit={event => { event.preventDefault(); void adminApi('/api/admin/logout',{}).then(() => window.location.assign(new URL('/admin/login',window.location.origin).href)); }}>
          <button type="submit" className="mt-2 flex min-h-11 w-full items-center rounded-xl px-3 text-left text-[0.95rem] hover:bg-paper-deep">
            Kirjaudu ulos
          </button>
        </form>
        <Link href="/" className="flex min-h-11 items-center rounded-xl px-3 text-[0.95rem] hover:bg-paper-deep" target="_blank">
          Avaa sivusto ↗
        </Link>
      </div>
    </nav>
  );

  // Hidden while a password change is required: /admin would only bounce back here.
  const back = restricted ? null : adminBackTarget(pathname);

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[17rem_1fr]">
      <header className="sticky top-0 z-30 flex h-16 min-w-0 items-center justify-between gap-2 border-b border-line bg-paper px-4 lg:hidden">
        <Link href="/admin" className="flex min-w-0 items-center gap-2 truncate font-display text-lg font-semibold text-pine">
          <BrandMark className="h-8 w-auto shrink-0" /> <span className="truncate">Ylläpito</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="admin-mobile-nav"
          className="min-h-11 shrink-0 rounded-full px-4 font-medium"
        >
          {open ? "Sulje" : "Valikko"}
        </button>
      </header>
      <div id="admin-mobile-nav" hidden={!open} className="fixed inset-x-0 bottom-0 top-16 z-20 overflow-y-auto bg-paper p-4 lg:hidden">
        {nav}
      </div>
      <aside className="hidden border-r border-line bg-paper-deep/40 p-5 lg:block">
        <div className="sticky top-5">
          <Link href="/admin" className="mb-8 flex items-center gap-2 px-3 font-display text-xl font-semibold text-pine">
            <BrandMark className="h-9 w-auto" knockout="#f3ebe3" /> Ylläpito
          </Link>
          {nav}
        </div>
      </aside>
      <main id="main" className="min-w-0 overflow-x-clip px-4 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto min-w-0 w-full max-w-6xl">
          {back && (
            <div className="mb-2">
              <BackLink href={back.href}>{back.label}</BackLink>
            </div>
          )}
          {!restricted && <PublicationStatus />}
          {children}
        </div>
      </main>
    </div>
  );
}
