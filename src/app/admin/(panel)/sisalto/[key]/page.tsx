import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/cms/ContentEditor";
import { imageOptions } from "@/lib/cms/image-options";
import { getPageDefinition } from "@/lib/cms/pages";
import { getPageState, listRevisions } from "@/lib/cms/store";
import { listVideos } from "@/lib/cms/videos";
import { getDb } from "@/lib/db";

export async function generateMetadata({ params }: PageProps<"/admin/sisalto/[key]">) {
  const def = getPageDefinition((await params).key);
  return { title: def?.label ?? "Sisältö" };
}

export default async function ContentPage({ params }: PageProps<"/admin/sisalto/[key]">) {
  const { key } = await params;
  const def = getPageDefinition(key);
  if (!def) notFound();
  const sql = getDb()!;
  const [state, revisions, options, videos] = await Promise.all([
    getPageState(sql, key),
    listRevisions(sql, key),
    imageOptions(sql),
    listVideos(sql),
  ]);
  return (
    <ContentEditor
      key={key}
      pageKey={key}
      label={def.label}
      publicPath={def.path}
      fields={def.fields}
      initialContent={state.draft}
      initialVersion={state.draftVersion}
      initialHasUnpublished={state.hasUnpublishedChanges}
      publishedAt={state.publishedAt}
      neverPublished={state.published === null}
      revisions={revisions}
      imageOptions={options}
      videoOptions={videos.map((v) => ({ ref: `video:${v.id}`, url: v.url, label: v.originalName || "Video" }))}
      defaults={def.defaults}
    />
  );
}
