import { VideoLibrary } from "@/components/admin/cms/VideoLibrary";
import { PageHeader } from "@/components/admin/ui";
import { getDb } from "@/lib/db";
import { listVideos, videoUsage } from "@/lib/cms/videos";

export const metadata = { title: "Videot" };

export default async function VideosPage() {
  const sql = getDb()!;
  const [items, usage] = await Promise.all([listVideos(sql), videoUsage(sql)]);
  return (
    <>
      <PageHeader
        title="Videot"
        lead="Sivustolle ladatut videot. Lataa videoita vetämällä ne alla olevaan alueeseen ja lisää ne sivuille Sisältö-kohdan Videot-osiossa. YouTube- ja Vimeo-videot lisätään linkkinä suoraan sivun Videot-osioon."
      />
      <VideoLibrary items={items.map((i) => ({ ...i, usedOn: usage.get(i.id) ?? [] }))} />
    </>
  );
}
