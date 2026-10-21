import {DraftPreview} from '@/components/admin/DraftPreview';
import {pageDefinitions} from '@/lib/cms/pages';
export const dynamic='force-static';
export const dynamicParams=false;
export const metadata={title:'Esikatselu',robots:{index:false,follow:false}};
export function generateStaticParams(){return pageDefinitions.map(page=>({key:page.key}));}
/** Worker authorizes this shell; draft data is available only through admin APIs. */
export default async function Page({params}:PageProps<'/admin/esikatselu/[key]'>){
  const {key}=await params;return <DraftPreview pageKey={key}/>;
}
