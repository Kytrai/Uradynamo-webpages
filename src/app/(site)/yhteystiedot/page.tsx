import type { Metadata } from "next";
import { ContactView } from "@/components/views/ContactView";
import { loadContact } from "@/lib/cms/source";
import { imageResolver } from "@/lib/cms/public";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { contact } = await loadContact();
  const img = await imageResolver();
  return pageMetadata({ title: "Yhteystiedot", description: contact.seo.description, path: "/yhteystiedot", seo: contact.seo, img });
}

export default async function ContactPage() {
  return <ContactView data={await loadContact()} />;
}
