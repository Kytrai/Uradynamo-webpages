"use client";

import { useEffect, useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/admin/ui";
import { parseVideoLink, videoEmbed } from "@/lib/cms/video-ref";
import { Dropzone, UploadProgressList } from "./Dropzone";
import { MediaPicker, type ImageOption } from "./MediaPicker";
import { SafeImg } from "./SafeImg";
import { MAX_VIDEO_BYTES, VIDEO_ACCEPT_ATTR, type UploadedMedia, type UploadedVideo } from "./upload";
import { useUploadQueue } from "./useUploadQueue";

export type VideoItem = { video: string; title: string; poster: string };
export type VideoOption = { ref: string; url: string; label: string };

export const videoOption = (v: UploadedVideo): VideoOption => ({
  ref: `video:${v.id}`,
  url: v.url,
  label: v.originalName || "Video",
});

const titleFromFile = (name: string) =>
  name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Video";

/**
 * Videos on a page: drop video files (uploaded with progress), paste a YouTube
 * or Vimeo link, or reuse an uploaded video. Each video has a title and an
 * optional cover image; reorder with the arrow buttons.
 */
export function VideosField({
  id,
  label,
  help,
  value,
  onChange,
  videoOptions,
  imageOptions,
  onVideoUploaded,
  onMediaChanged,
  max = 6,
}: {
  id: string;
  label: string;
  help?: string;
  value: VideoItem[];
  onChange: (v: VideoItem[]) => void;
  videoOptions: VideoOption[];
  imageOptions: ImageOption[];
  onVideoUploaded: (v: UploadedVideo) => void;
  onMediaChanged: (m: UploadedMedia) => void;
  max?: number;
}) {
  const items = value;
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [posterFor, setPosterFor] = useState<number | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // Latest items, so several uploads finishing in a row all get appended.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const append = (added: VideoItem[]) => {
    const current = itemsRef.current;
    const next = [...current, ...added.slice(0, max - current.length)];
    itemsRef.current = next;
    onChange(next);
  };

  const { queue, rejected, add, dismiss } = useUploadQueue((v) => {
    onVideoUploaded(v);
    append([{ video: `video:${v.id}`, title: titleFromFile(v.originalName), poster: "" }]);
  }, "video");

  const set = (i: number, patch: Partial<VideoItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  const addLink = () => {
    const ref = parseVideoLink(link);
    if (!ref) {
      setLinkError("Linkkiä ei tunnistettu. Liitä YouTube- tai Vimeo-videon osoite, esim. https://www.youtube.com/watch?v=…");
      return;
    }
    setLinkError(null);
    setLink("");
    append([{ video: ref, title: `${videoEmbed(ref)?.providerName ?? ""}-video`, poster: "" }]);
  };

  const btn = "min-h-10 min-w-10 rounded-full border border-ink/15 bg-white px-2.5 text-sm hover:bg-paper-deep disabled:opacity-40";
  const pill = "min-h-11 rounded-full border border-pine/30 bg-white px-4 text-[0.95rem] font-medium text-pine hover:bg-pine hover:text-paper";

  return (
    <fieldset className="min-w-0">
      <legend className={labelClass}>{label}</legend>
      {help && <p className="mb-4 text-sm text-ink-soft">{help}</p>}

      {items.length > 0 && (
        <ol className="mb-5 grid gap-4 lg:grid-cols-2" aria-label={`${label}: ${items.length} ${items.length === 1 ? "video" : "videota"}`}>
          {items.map((item, i) => {
            const own = item.video.startsWith("video:") ? videoOptions.find((o) => o.ref === item.video) : null;
            const embed = videoEmbed(item.video);
            const poster = item.poster ? imageOptions.find((o) => o.ref === item.poster) : null;
            return (
              <li key={`${item.video}-${i}`} className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
                <div className="relative aspect-video bg-ink">
                  {own ? (
                    <video
                      src={`${own.url}#t=0.1`}
                      poster={poster?.url}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={`Esikatselu: ${item.title}`}
                      className="h-full w-full object-contain"
                    />
                  ) : embed ? (
                    <>
                      {poster ? (
                        <SafeImg quiet src={poster.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-pine to-ink" />
                      )}
                      <a
                        href={embed.watchUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="absolute inset-0 flex items-center justify-center text-paper underline-offset-4 hover:underline"
                      >
                        <span className="rounded-full bg-ink/70 px-4 py-2 text-sm">Avaa {embed.providerIn} ↗</span>
                      </a>
                    </>
                  ) : (
                    <span className="flex h-full items-center justify-center p-4 text-center text-sm text-paper">Videota ei löytynyt. Poista tämä ja lisää video uudelleen.</span>
                  )}
                  <span className="absolute left-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-xs text-paper">
                    {i + 1} · {own ? "Oma video" : (embed?.providerName ?? "")}
                  </span>
                </div>
                <div className="space-y-3 p-3">
                  <div>
                    <label htmlFor={`${id}-title-${i}`} className="mb-1 block text-sm font-medium">
                      Videon nimi (näkyy sivulla)
                    </label>
                    <input
                      id={`${id}-title-${i}`}
                      value={item.title}
                      maxLength={120}
                      onChange={(e) => set(i, { title: e.target.value })}
                      aria-invalid={item.title.trim() ? undefined : true}
                      className={`${inputClass} min-h-11`}
                    />
                    {!item.title.trim() && <p className="mt-1 text-sm text-error">Anna videolle nimi.</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {poster && <SafeImg quiet src={poster.url} alt="" className="h-10 w-16 shrink-0 rounded object-cover" />}
                    <button type="button" className={btn} onClick={() => setPosterFor(i)} aria-label={`${poster ? "Vaihda" : "Valitse"} kansikuva, video ${i + 1}`}>
                      {poster ? "Vaihda kansikuva" : "Valitse kansikuva"}
                    </button>
                    {poster && (
                      <button type="button" className={btn} onClick={() => set(i, { poster: "" })} aria-label={`Poista kansikuva, video ${i + 1}`}>
                        Poista kansikuva
                      </button>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <button type="button" className={btn} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Siirrä video ${i + 1} aiemmaksi`}>
                      ←
                    </button>
                    <button type="button" className={btn} disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={`Siirrä video ${i + 1} myöhemmäksi`}>
                      →
                    </button>
                    <span className="flex-1" />
                    <button type="button" className={`${btn} text-error`} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Poista video ${i + 1} sivulta`}>
                      ✕
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {items.length < max ? (
        <div className="space-y-4">
          <Dropzone
            compact={items.length > 0}
            icon="video"
            accept={VIDEO_ACCEPT_ATTR}
            title={items.length ? "Lisää video vetämällä se tähän" : "Vedä video tähän"}
            buttonLabel="Valitse video"
            hint={`MP4, WebM tai MOV, enintään ${MAX_VIDEO_BYTES / 1024 / 1024} Mt. Pidemmät videot kannattaa ladata YouTubeen tai Vimeoon ja lisätä linkkinä.`}
            onFiles={(files) => void add(files)}
            testId={`${id}-dropzone`}
          />
          <UploadProgressList queue={queue} rejected={rejected} onDismiss={dismiss} rejectedHint="ei MP4/WebM/MOV" />
          <div>
            <label htmlFor={`${id}-link`} className="mb-1 block text-sm font-medium">
              Tai lisää YouTube- tai Vimeo-linkki
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id={`${id}-link`}
                type="url"
                inputMode="url"
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setLinkError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=…"
                aria-invalid={linkError ? true : undefined}
                aria-describedby={linkError ? `${id}-link-error` : undefined}
                className={`${inputClass} min-h-11 min-w-0 sm:flex-1`}
              />
              <button type="button" onClick={addLink} disabled={!link.trim()} className={`${pill} disabled:opacity-50`}>
                Lisää linkki
              </button>
            </div>
            {linkError && (
              <p id={`${id}-link-error`} role="alert" className="mt-1.5 text-sm text-error">
                {linkError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {videoOptions.length > 0 && (
              <button type="button" onClick={() => setLibraryOpen(true)} className={pill}>
                Valitse aiemmin ladattu video
              </button>
            )}
            <span className="text-sm text-ink-soft">
              {items.length} / {max} videota
            </span>
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-soft">Osiossa on enimmäismäärä videoita ({max}).</p>
      )}

      <MediaPicker
        open={posterFor !== null}
        onClose={() => setPosterFor(null)}
        title="Valitse videon kansikuva"
        options={imageOptions}
        current={posterFor !== null ? items[posterFor]?.poster : undefined}
        onUploaded={onMediaChanged}
        onChoose={(refs) => posterFor !== null && set(posterFor, { poster: refs[0] })}
      />
      <VideoPicker
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        options={videoOptions}
        onChoose={(o) => append([{ video: o.ref, title: titleFromFile(o.label), poster: "" }])}
      />
    </fieldset>
  );
}

/** Pick one of the already uploaded videos. */
function VideoPicker({
  open,
  onClose,
  options,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  options: VideoOption[];
  onChoose: (o: VideoOption) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={onClose}
      aria-label="Valitse video"
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(56rem,calc(100vw-1rem))] max-w-none rounded-2xl bg-paper p-0 backdrop:bg-ink/50"
    >
      <div className="flex max-h-[calc(100dvh-1rem)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="font-sans text-lg font-semibold text-ink">Valitse video</h2>
          <button type="button" className="min-h-11 rounded-full px-4 hover:bg-paper-deep" onClick={onClose}>
            Sulje
          </button>
        </div>
        <ul className="grid min-h-0 gap-3 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
          {open &&
            options.map((o) => (
              <li key={o.ref} className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
                <video src={`${o.url}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true" className="aspect-video w-full bg-ink object-contain" />
                <div className="flex items-center gap-2 p-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{o.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onChoose(o);
                      onClose();
                    }}
                    className="min-h-10 shrink-0 rounded-full bg-pine px-4 text-sm font-semibold text-paper hover:bg-pine-deep"
                    aria-label={`Valitse video ${o.label}`}
                  >
                    Valitse
                  </button>
                </div>
              </li>
            ))}
        </ul>
      </div>
    </dialog>
  );
}
