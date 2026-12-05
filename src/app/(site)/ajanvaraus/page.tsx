import type { Metadata } from "next";
import { connection } from "next/server";
import { BookingView } from "@/components/views/BookingView";
import { loadBookingPage, loadBookingServices } from "@/lib/cms/source";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { page, img } = await loadBookingPage();
  return pageMetadata({ title: page.heading, description: page.lead, path: "/ajanvaraus", seo: page.seo, img });
}

export default async function BookingPage({ searchParams }: PageProps<"/ajanvaraus">) {
  await connection(); // Always render at request time: services and times are live data.
  const { palvelu } = await searchParams;
  const [data, services] = await Promise.all([loadBookingPage(), loadBookingServices()]);
  return <BookingView data={data} services={services} initialService={typeof palvelu === "string" ? palvelu : undefined} />;
}
