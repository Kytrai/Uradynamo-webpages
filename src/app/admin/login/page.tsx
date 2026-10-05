import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand/BrandMark";
import { inputClass, labelClass } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/ButtonLink";
import { getAdmin } from "@/lib/admin/auth";
import { isAuthConfigured } from "@/lib/admin/supabase-auth";

export const metadata: Metadata = { title: "Kirjaudu" };
export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  tunnus: "Sähköposti tai salasana on väärin, tai tunnuksella ei ole ylläpito-oikeutta.",
  liikaa: "Liian monta kirjautumisyritystä. Odota 15 minuuttia ja yritä uudelleen.",
  palvelu: "Kirjautuminen ei juuri nyt onnistu. Yritä hetken kuluttua uudelleen.",
};

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  if (await getAdmin().catch(() => null)) redirect("/admin");
  const { virhe, uloskirjattu } = await searchParams;
  const error = typeof virhe === "string" ? errors[virhe] : undefined;
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark className="h-16 w-auto" />
          <h1 className="mt-3 text-[1.75rem]">UraDynamo ylläpito</h1>
        </div>
        {uloskirjattu && !error && (
          <p role="status" className="mb-4 rounded-xl bg-pine-soft px-4 py-3 text-pine-deep">
            Olet kirjautunut ulos.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-rose-soft px-4 py-3">
            {error}
          </p>
        )}
        {!isAuthConfigured() ? (
          <p className="rounded-xl bg-rose-soft px-4 py-3">Kirjautumista ei ole vielä otettu käyttöön.</p>
        ) : (
          <form action="/api/admin/login" method="post" className="space-y-4 rounded-2xl border border-line bg-white/70 p-6">
            <div>
              <label htmlFor="email" className={labelClass}>
                Sähköposti
              </label>
              <input id="email" name="email" type="email" autoComplete="username" required className={inputClass} />
            </div>
            <div>
              <label htmlFor="password" className={labelClass}>
                Salasana
              </label>
              <input id="password" name="password" type="password" autoComplete="current-password" required className={inputClass} />
            </div>
            <button type="submit" className={buttonClass("primary", "w-full")}>
              Kirjaudu
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
