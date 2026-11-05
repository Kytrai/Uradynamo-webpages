import type { Metadata, Viewport } from "next";
import { Allura, Montserrat, Playfair_Display } from "next/font/google";
import { site } from "@/content/site";
import { getSiteUrl, isIndexable } from "@/lib/site-url";
import "./globals.css";

const sans = Montserrat({ subsets: ["latin"], variable: "--nf-sans", display: "swap" });
const display = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--nf-display",
  display: "swap",
});
const script = Allura({ subsets: ["latin"], weight: "400", variable: "--nf-script", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: `${site.legalName} – ${site.tagline}`,
    template: `%s | ${site.name}`,
  },
  description: site.shortDescription,
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: site.locale,
    siteName: site.name,
    title: `${site.legalName} – ${site.tagline}`,
    description: site.shortDescription,
    url: "/",
  },
  twitter: { card: "summary_large_image" },
  robots: isIndexable() ? { index: true, follow: true } : { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: "#f5ede1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-scroll-behavior lets Next.js suspend the global smooth scrolling during
    // route transitions, so a new page opens at the top instead of animating (and
    // possibly stopping midway) from the previous page's position. Same-page hash
    // links still scroll smoothly.
    <html
      lang="fi"
      data-scroll-behavior="smooth"
      className={`${sans.variable} ${display.variable} ${script.variable}`}
    >
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
