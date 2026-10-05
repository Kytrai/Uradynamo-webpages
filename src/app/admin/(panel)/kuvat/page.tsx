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
        lead="Kaikki sivuston kuvat yhdessä paikassa. Lataa kuvia vetämällä ne alla olevaan alueeseen. Avaa kuva lisätäksesi kuvauksen, valitaksesi rajauksen tai vaihtaaksesi tiedoston."
      />
      <MediaLibrary items={items.map((i) => ({ ...i, usedOn: usage.get(i.id) ?? [] }))} />
    </>
  );
}
