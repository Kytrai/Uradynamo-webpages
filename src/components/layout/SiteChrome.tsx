import { JsonLd } from "@/components/seo/JsonLd";
import { loadSettings, type ContentMode } from "@/lib/cms/source";
import { organizationSchema } from "@/lib/seo";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Public site frame: header, main landmark, footer and organisation schema. */
export async function SiteChrome({ children, mode }: { children: React.ReactNode; mode?: ContentMode }) {
  const settings = await loadSettings(mode);
  return (
    <>
      <SiteHeader instagram={settings.social.instagram} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter settings={settings} />
      <JsonLd data={organizationSchema(settings)} />
    </>
  );
}
