import { MediaLibrary } from "@/components/admin/cms/MediaLibrary";
import { PageHeader } from "@/components/admin/ui";
import { listMedia, mediaUsage } from "@/lib/cms/media";
import { getDb } from "@/lib/db";

export const metadata = { title: "Kuvat" };

export default async function MediaPage() {
  const sql = getDb()!;
  const [items, usage] = await Promise.all([listMedia(sql), mediaUsage(sql)]);
  return (
    <>
      <PageHeader
        title="Kuvat"
        lead="Lataa omat kuvasi tänne ja valitse ne sivuille sisällön muokkauksessa. Kuvat pienennetään ja optimoidaan automaattisesti."
      />
      <MediaLibrary items={items.map((i) => ({ ...i, usedOn: usage.get(i.id) ?? [] }))} />
    </>
  );
}
