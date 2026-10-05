"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dropzone, UploadProgressList } from "./Dropzone";
import { MAX_VIDEO_BYTES, VIDEO_ACCEPT_ATTR, deleteVideo, type UploadedVideo } from "./upload";
import { useUploadQueue } from "./useUploadQueue";

type Item = UploadedVideo & { usedOn: string[] };

const fmtDate = (iso: string) => new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki" }).format(new Date(iso));
const fmtSize = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString("fi-FI", { maximumFractionDigits: 1 })} Mt`;
const fmtDuration = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

/** Uploaded videos: upload several at once, preview, see where each is used, delete unused ones. */
export function VideoLibrary({ items: initial }: { items: Item[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const { queue, rejected, add, dismiss } = useUploadQueue((v) => setItems((list) => [{ ...v, usedOn: [] }, ...list]), "video");

  async function remove(item: Item) {
    if (!window.confirm(`Poistetaanko video "${item.originalName || "Video"}" pysyvästi?`)) return;
    try {
      await deleteVideo(item.id);
      setItems((list) => list.filter((x) => x.id !== item.id));
      setStatus({ ok: true, text: "Video poistettu." });
      router.refresh();
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <>
      <Dropzone
        icon="video"
        accept={VIDEO_ACCEPT_ATTR}
        title="Vedä videot tähän"
        buttonLabel="Valitse videot koneelta"
        hint={`MP4, WebM tai MOV, enintään ${MAX_VIDEO_BYTES / 1024 / 1024} Mt per video. Suosittelemme MP4-muotoa (toimii kaikissa selaimissa). Pidemmät videot kannattaa ladata YouTubeen tai Vimeoon ja lisätä sivulle linkkinä.`}
        onFiles={(files) => void add(files)}
        testId="video-library-dropzone"
      />
      <div className="mt-3">
        <UploadProgressList queue={queue} rejected={rejected} onDismiss={dismiss} rejectedHint="ei MP4/WebM/MOV" />
      </div>

      {status && (
        <p role={status.ok ? "status" : "alert"} className={`mt-6 ${status.ok ? "text-pine" : "text-error"}`}>
          {status.text}
        </p>
      )}

      <p className="mb-4 mt-8 text-ink-soft" aria-live="polite">
        {items.length} {items.length === 1 ? "video" : "videota"}
      </p>
      {items.length === 0 ? (
        <p className="text-ink-soft">Ei vielä ladattuja videoita.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white/80">
              <video
                src={`${item.url}#t=0.1`}
                controls
                playsInline
                preload="metadata"
                aria-label={`Esikatselu: ${item.originalName || "Video"}`}
                className="aspect-video w-full bg-ink object-contain"
              />
              <div className="space-y-1.5 p-4">
                <p className="truncate font-medium">{item.originalName || "Video"}</p>
                <p className="text-sm text-ink-soft">
                  {[fmtSize(item.sizeBytes), fmtDuration(item.durationSeconds), item.width && item.height ? `${item.width} × ${item.height}` : "", fmtDate(item.createdAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-sm text-ink-soft">{item.usedOn.length ? `Käytössä: ${item.usedOn.join(", ")}` : "Ei käytössä"}</p>
                <button
                  type="button"
                  onClick={() => remove(item)}
                  disabled={item.usedOn.length > 0}
                  title={item.usedOn.length ? "Poista video ensin sivuilta" : undefined}
                  className="mt-2 min-h-10 rounded-full px-1 text-sm text-error underline disabled:no-underline disabled:opacity-40"
                  aria-label={item.usedOn.length ? `Käytössä olevaa videota ${item.originalName} ei voi poistaa` : `Poista video ${item.originalName}`}
                >
                  {item.usedOn.length ? "Käytössä olevaa videota ei voi poistaa" : "Poista video"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
