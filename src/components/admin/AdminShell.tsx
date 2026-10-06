"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { adminNav } from "./nav";
import { adminApi } from "@/lib/cloudflare/client";

export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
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
      {adminNav.map((group) => (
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

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[17rem_1fr]">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-paper px-4 lg:hidden">
        <Link href="/admin" className="flex items-center gap-2 font-display text-lg font-semibold text-pine">
          <BrandMark className="h-8 w-auto" /> Ylläpito
        </Link>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="admin-mobile-nav"
          className="min-h-11 rounded-full px-4 font-medium"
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
      <main id="main" className="min-w-0 px-4 py-6 sm:px-8 sm:py-10">
        {children}
      </main>
    </div>
  );
}
