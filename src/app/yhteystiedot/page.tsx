import Link from "next/link";
import { ContactForm } from "@/components/contact/ContactForm";
import { Arrow } from "@/components/ui/ButtonLink";
import { site } from "@/content/site";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Yhteystiedot",
  description: "Ota yhteyttä UraDynamoon: kysymykset, koulutustarjouspyynnöt ja yhteistyö.",
  path: "/yhteystiedot",
});

const topics = ["koulutus", "ryhma", "yleinen"] as const;

export default async function ContactPage({ searchParams }: PageProps<"/yhteystiedot">) {
  const { aihe } = await searchParams;
  const topic = topics.find((t) => t === aihe);

  return (
    <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <p className="eyebrow">Yhteystiedot</p>
          <h1 className="mt-5 text-headline">Kerro, miten voimme auttaa.</h1>
          <p className="mt-6 max-w-md text-lead text-ink-soft">
            Vastaamme yleensä yhden–kahden arkipäivän kuluessa. Koulutuksista ja ryhmistä saat tarjouksen
            viestisi perusteella.
          </p>
          <div className="mt-10 border-t border-line">
            <Link href="/ajanvaraus" className="group flex min-h-16 items-center justify-between border-b border-line text-lg">
              Haluatko varata ajan suoraan?
              <Arrow className="text-pine group-hover:translate-x-1" />
            </Link>
            {site.contact.publicPhone && (
              <p className="border-b border-line py-5">
                <span className="block text-sm text-ink-soft">Puhelin</span>
                <a href={`tel:${site.contact.publicPhone.replace(/\s/g, "")}`} className="text-lg">
                  {site.contact.publicPhone}
                </a>
              </p>
            )}
            {site.social.instagram && (
              <a
                href={site.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-16 items-center justify-between border-b border-line text-lg"
              >
                Instagram
                <span className="sr-only"> (avautuu uuteen välilehteen)</span>
                <Arrow className="text-pine group-hover:translate-x-1" />
              </a>
            )}
          </div>
        </div>
        <div className="lg:col-span-7">
          <div className="rounded-[1.75rem] bg-paper-deep/60 p-6 sm:p-10">
            <ContactForm topic={topic} />
          </div>
          <p className="mt-5 text-sm text-ink-soft">
            Lähettämällä viestin hyväksyt, että tietojasi käsitellään yhteydenottoon vastaamiseksi{" "}
            <Link href="/tietosuoja" className="link-underline">
              tietosuojaselosteen
            </Link>{" "}
            mukaisesti.
          </p>
        </div>
      </div>
    </div>
  );
}
