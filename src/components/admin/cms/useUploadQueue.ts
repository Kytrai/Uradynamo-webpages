"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { splitImageFiles, uploadImage, type UploadedMedia } from "./upload";

export type QueueItem = {
  key: string;
  name: string;
  previewUrl: string;
  progress: number;
  status: "waiting" | "uploading" | "done" | "error";
  error?: string;
  item?: UploadedMedia;
};

/** Uploads dropped/picked files one after another, with per-file progress. */
export function useUploadQueue(onUploaded: (item: UploadedMedia) => void) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const running = useRef<Promise<void>>(Promise.resolve());
  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  });

  const patch = (key: string, p: Partial<QueueItem>) =>
    setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const add = useCallback((files: Iterable<File>) => {
    const { images, rejected: bad } = splitImageFiles(files);
    setRejected(bad);
    const entries = images.map((file) => ({
      file,
      entry: {
        key: crypto.randomUUID(),
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
        status: "waiting" as const,
      },
    }));
    setQueue((q) => [...entries.map((e) => e.entry), ...q]);
    for (const { file, entry } of entries) {
      running.current = running.current.then(async () => {
        patch(entry.key, { status: "uploading" });
        try {
          const item = await uploadImage(file, "", (progress) => patch(entry.key, { progress }));
          patch(entry.key, { status: "done", progress: 100, item });
          onUploadedRef.current(item);
        } catch (error) {
          patch(entry.key, { status: "error", error: (error as Error).message });
        }
      });
    }
    return running.current;
  }, []);

  const dismiss = useCallback((key: string) => setQueue((q) => q.filter((x) => x.key !== key)), []);
  const busy = queue.some((q) => q.status === "waiting" || q.status === "uploading");

  return { queue, rejected, add, dismiss, busy };
}
