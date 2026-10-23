import {NotFoundMessage} from '@/components/layout/NotFoundMessage';
import {SiteChrome} from '@/components/layout/SiteChrome';
import {getPageDefinition,type SettingsContent} from '@/lib/cms/pages';
// Packaging source only; publication-mode Worker serves this with HTTP 404.
export const dynamic='force-static';
export const metadata={robots:{index:false,follow:false}};
export default function StaticNotFound(){return <SiteChrome settings={getPageDefinition('asetukset')!.defaults as SettingsContent}><NotFoundMessage/></SiteChrome>;}
