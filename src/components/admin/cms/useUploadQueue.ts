"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { splitImageFiles, splitVideoFiles, uploadImage, uploadVideo, type UploadedMedia, type UploadedVideo } from "./upload";

export type QueueItem = {
  key: string;
  name: string;
  /** Object URL for an image thumbnail; empty for videos. */
  previewUrl: string;
  kind: "image" | "video";
  progress: number;
  status: "waiting" | "uploading" | "done" | "error";
  error?: string;
};

type Kinds = { image: UploadedMedia; video: UploadedVideo };

const handlers = {
  image: { split: (f: Iterable<File>) => { const r = splitImageFiles(f); return { accepted: r.images, rejected: r.rejected }; }, upload: (file: File, p: (n: number) => void) => uploadImage(file, "", p) },
  video: { split: splitVideoFiles, upload: uploadVideo },
} as const;

/** Uploads dropped/picked files one after another, with per-file progress. */
export function useUploadQueue<K extends keyof Kinds = "image">(onUploaded: (item: Kinds[K]) => void, kind: K = "image" as K) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const running = useRef<Promise<void>>(Promise.resolve());
  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  });

  const patch = (key: string, p: Partial<QueueItem>) =>
    setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const add = useCallback(
    (files: Iterable<File>) => {
      const { split, upload } = handlers[kind];
      const { accepted, rejected: bad } = split(files);
      setRejected(bad);
      const entries = accepted.map((file) => ({
        file,
        entry: {
          key: crypto.randomUUID(),
          name: file.name,
          previewUrl: kind === "image" ? URL.createObjectURL(file) : "",
          kind,
          progress: 0,
          status: "waiting" as const,
        },
      }));
      setQueue((q) => [...entries.map((e) => e.entry), ...q]);
      for (const { file, entry } of entries) {
        running.current = running.current.then(async () => {
          patch(entry.key, { status: "uploading" });
          try {
            const item = (await upload(file, (progress) => patch(entry.key, { progress }))) as Kinds[K];
            patch(entry.key, { status: "done", progress: 100 });
            onUploadedRef.current(item);
          } catch (error) {
            patch(entry.key, { status: "error", error: (error as Error).message });
          }
        });
      }
      return running.current;
    },
    [kind],
  );

  const dismiss = useCallback((key: string) => setQueue((q) => q.filter((x) => x.key !== key)), []);
  const busy = queue.some((q) => q.status === "waiting" || q.status === "uploading");

  return { queue, rejected, add, dismiss, busy };
}
