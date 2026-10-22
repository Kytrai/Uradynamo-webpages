import { CloudflareAdmin } from "@/components/admin/CloudflareAdmin";
import {pageDefinitions} from '@/lib/cms/pages';
export function generateStaticParams(){return pageDefinitions.map(({key})=>({key}));}
export const dynamicParams=false;
export default async function Page({params}: PageProps<"/admin/sisalto/[key]">) { const {key} = await params; return <CloudflareAdmin section="content" pageKey={key} />; }
