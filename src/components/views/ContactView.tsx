import { CONTACT_EMAIL } from "@/lib/email-config";
import Link from "next/link";
import { ContactForm } from "@/components/contact/ContactForm";
import { InstagramIcon } from "@/components/brand/InstagramIcon";
import { Arrow } from "@/components/ui/ButtonLink";
import { RichText } from "@/components/ui/RichText";
import type { loadContact } from "@/lib/cms/source";

type Topic = "koulutus" | "ryhma" | "yleinen";

export function ContactView({ data, topic }: { data: Awaited<ReturnType<typeof loadContact>>; topic?: Topic }) {
  const { contact, settings } = data;
  const phone = settings.company.phone;
  const instagram = settings.social.instagram;
  return (
    <div className="container-site pb-24 pt-10 sm:pt-16 lg:pb-32 lg:pt-20">
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <p className="eyebrow">{contact.eyebrow}</p>
          <h1 className="mt-5 text-headline">{contact.heading}</h1>
          <RichText html={contact.lead} className="mt-6 max-w-md text-lead text-ink-soft" />
          <div className="mt-10 border-t border-line">
            <Link href="/ajanvaraus" className="group flex min-h-16 items-center justify-between border-b border-line text-lg">
              {contact.bookingLink}
              <Arrow className="text-rose group-hover:translate-x-1" />
            </Link>
            <p className="border-b border-line py-5"><span className="block text-sm text-ink-soft">S?hk?posti</span><a className="break-all text-lg" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
            {phone && (
              <p className="border-b border-line py-5">
                <span className="block text-sm text-ink-soft">Puhelin</span>
                <a href={`tel:${phone.replace(/\s/g, "")}`} className="text-lg">
                  {phone}
                </a>
              </p>
            )}
            {instagram && (
              <a
                href={instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-16 items-center justify-between border-b border-line text-lg"
              >
                <span className="inline-flex items-center gap-3">
                  <InstagramIcon className="size-6" />
                  Instagram
                  <span className="sr-only"> (avautuu uuteen välilehteen)</span>
                </span>
                <Arrow className="text-rose group-hover:translate-x-1" />
              </a>
            )}
          </div>
        </div>
        <div className="lg:col-span-7">
          <div className="rounded-[1.75rem] bg-paper-deep/60 p-6 sm:p-10">
            <ContactForm
              topic={topic}
              texts={{ formNote: contact.formNote, successTitle: contact.successTitle, successText: contact.successText }}
            />
          </div>
          <p className="mt-5 text-sm text-ink-soft">
            {contact.privacyNote}{" "}
            <Link href="/tietosuoja" className="link-underline">
              Tietosuojaseloste
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
