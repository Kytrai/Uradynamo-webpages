import { JsonLd } from "@/components/seo/JsonLd";
import { loadSettings, type ContentMode } from "@/lib/cms/source";
import { organizationSchema } from "@/lib/seo";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Public site frame: header, main landmark, footer and organisation schema. */
export async function SiteChrome({ children, mode, settings: supplied }: { children: React.ReactNode; mode?: ContentMode; settings?: Awaited<ReturnType<typeof loadSettings>> }) {
  const settings = supplied ?? await loadSettings(mode);
  return (
    <>
      <SiteHeader instagram={settings.social.instagram} />
      {/* tabIndex lets the "Siirry sisältöön" skip link move keyboard focus here,
          not just scroll; the outline is suppressed on this page-sized region. */}
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <SiteFooter settings={settings} />
      <JsonLd data={organizationSchema(settings)} />
    </>
  );
}
