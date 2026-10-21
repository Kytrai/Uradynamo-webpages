import { SiteChrome } from "@/components/layout/SiteChrome";
import { PublicationVersion } from '@/components/layout/PublicationVersion';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteChrome><PublicationVersion />{children}</SiteChrome>;
}
