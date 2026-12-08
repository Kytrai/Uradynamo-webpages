import Link from "next/link";
import { legalNav, site } from "@/content/site";
import type { SiteNavigation } from "@/lib/cms/navigation";
import type { SettingsContent } from "@/lib/cms/pages";
import { InstagramIcon } from "@/components/brand/InstagramIcon";
import { LogoSeal } from "./Logo";

export function SiteFooter({ settings, nav }: { settings: SettingsContent; nav: SiteNavigation }) {
  const { serviceNav, mainNav, labels } = nav;
  const phone = settings.company.phone;
  const instagram = settings.social.instagram;
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-line bg-paper-deep">
      <div className="container-site grid gap-12 py-16 md:grid-cols-3 md:py-20 lg:grid-cols-12">
        <div className="flex flex-col items-center md:col-span-3 md:items-start lg:col-span-5">
          <LogoSeal
            motto={settings.brand.motto}
            signature={settings.brand.signature}
            className="w-[14.4rem] sm:w-64 md:w-80"
          />
        </div>

        <nav aria-label={labels.footerServices} className="lg:col-span-3">
          <h2 className="eyebrow mb-4 font-sans">{labels.footerServices}</h2>
          <ul className="space-y-2.5">
            {serviceNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-rose-text">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Sivusto" className="lg:col-span-2">
          <h2 className="eyebrow mb-4 font-sans">{labels.footerSite}</h2>
          <ul className="space-y-2.5">
            {mainNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-rose-text">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="lg:col-span-2">
          <h2 className="eyebrow mb-4 font-sans">{labels.footerContact}</h2>
          <ul className="space-y-2.5">
            <li>
              <Link href="/yhteystiedot" className="hover:text-rose-text">
                {labels.footerContactLink}
              </Link>
            </li>
            {phone && (
              <li>
                <a href={`tel:${phone.replace(/\s/g, "")}`} className="hover:text-rose-text">
                  {phone}
                </a>
              </li>
            )}
            {instagram && (
              <li>
                <a
                  href={instagram}
                  className="inline-flex items-center gap-2 hover:text-rose-text"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <InstagramIcon className="size-5" />
                  Instagram
                  <span className="sr-only"> (avautuu uuteen välilehteen)</span>
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="container-site flex flex-col gap-3 py-6 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {site.legalName}
            {settings.company.businessId ? ` · Y-tunnus ${settings.company.businessId}` : ""}
          </p>
          <ul className="flex gap-6">
            {legalNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <p className="container-site pb-6 text-xs text-ink-soft">
          Sivuston toteutus: {" "}
          <a
            href="https://kytrai.fi"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-ink"
          >
            Kytrai Oy
            <span className="sr-only"> (avautuu uuteen välilehteen)</span>
          </a>
        </p>
      </div>
    </footer>
  );
}
