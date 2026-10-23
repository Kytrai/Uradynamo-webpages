import {notFound} from 'next/navigation';
import {AdminDraftPreview} from '@/components/admin/AdminDraftPreview';
import {getPageDefinition,pageDefinitions} from '@/lib/cms/pages';

export const dynamic='force-static';
export const dynamicParams=false;
export const metadata={title:'Esikatselu',robots:{index:false,follow:false}};
export function generateStaticParams(){return pageDefinitions.map(def=>({key:def.key}));}

/** Identity-free shell only; Worker page gate and API gates check live sessions. */
export default async function PreviewPage({params}:PageProps<'/admin/esikatselu/[key]'>){
  const {key}=await params;
  if(!getPageDefinition(key))notFound();
  return <AdminDraftPreview pageKey={key}/>;
}
