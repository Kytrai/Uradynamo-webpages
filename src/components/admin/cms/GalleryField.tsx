"use client";

import { useEffect, useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/admin/ui";
import { Dropzone, UploadProgressList } from "./Dropzone";
import { ImageDetailsDialog, type EditableImage } from "./ImageDetailsDialog";
import { MediaPicker, type ImageOption } from "./MediaPicker";
import { SafeImg } from "./SafeImg";
import type { UploadedMedia } from "./upload";
import { useUploadQueue } from "./useUploadQueue";

export type GalleryItem = { image: string; caption: string };

/**
 * Add any number of photos to a page section. Drop many files at once, pick
 * from the library, write captions, reorder by dragging (or with the arrow
 * buttons) and remove.
 */
export function GalleryField({
  id,
  label,
  help,
  value,
  onChange,
  options,
  onMediaChanged,
  max = 24,
}: {
  id: string;
  label: string;
  help?: string;
  /** Current images (pass [] when empty). */
  value: GalleryItem[];
  onChange: (v: GalleryItem[]) => void;
  options: ImageOption[];
  onMediaChanged: (m: UploadedMedia) => void;
  max?: number;
}) {
  const items = value;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<EditableImage | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  // Latest items, so several uploads finishing in a row all get appended.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const append = (refs: string[]) => {
    const current = itemsRef.current;
    const next = [...current, ...refs.slice(0, max - current.length).map((image) => ({ image, caption: "" }))];
    itemsRef.current = next;
    onChange(next);
  };

  const { queue, rejected, add, dismiss } = useUploadQueue((item) => {
    onMediaChanged(item);
    append([`media:${item.id}`]);
  });

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  const btn = "min-h-10 min-w-10 rounded-full border border-ink/15 bg-white px-2.5 text-sm hover:bg-paper-deep disabled:opacity-40";

  return (
    <fieldset className="min-w-0">
      <legend className={labelClass}>{label}</legend>
      {help && <p className="mb-4 text-sm text-ink-soft">{help}</p>}

      {items.length > 0 && (
        <ol className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label={`${label}: ${items.length} kuvaa`}>
          {items.map((item, i) => {
            const opt = options.find((o) => o.ref === item.image);
            const isOwn = item.image.startsWith("media:");
            return (
              <li
                key={`${item.image}-${i}`}
                draggable
                onDragStart={(e) => {
                  setDragIndex(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  move(dragIndex, i);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`min-w-0 overflow-hidden rounded-xl border bg-white [overflow-wrap:anywhere] ${dragIndex === i ? "border-pine opacity-60" : "border-line"}`}
              >
                <div className="relative aspect-[4/3] cursor-grab bg-paper-deep active:cursor-grabbing">
                  <SafeImg src={opt?.url ?? ""} alt={opt?.alt ?? ""} className="h-full w-full object-cover" style={{ objectPosition: `${opt?.focalX ?? 50}% ${opt?.focalY ?? 50}%` }} />
                  <span className="absolute left-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-xs text-paper">{i + 1}</span>
                </div>
                <div className="space-y-2 p-3">
                  <label htmlFor={`${id}-cap-${i}`} className="sr-only">
                    Kuvateksti, kuva {i + 1}
                  </label>
                  <input
                    id={`${id}-cap-${i}`}
                    value={item.caption}
                    maxLength={160}
                    placeholder="Kuvateksti (valinnainen)"
                    onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))}
                    className={`${inputClass} min-h-11`}
                  />
                  {isOwn && opt && !opt.alt && <p className="text-xs text-rose-text">Kuvaus puuttuu – lisää kohdasta Rajaa ja kuvaa.</p>}
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <button type="button" className={btn} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Siirrä kuva ${i + 1} aiemmaksi`}>
                      ←
                    </button>
                    <button type="button" className={btn} disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={`Siirrä kuva ${i + 1} myöhemmäksi`}>
                      →
                    </button>
                    <span className="flex-1" />
                    {isOwn && opt && (
                      <button
                        type="button"
                        className={btn}
                        onClick={() =>
                          setEditing({ id: item.image.slice(6), url: opt.url, alt: opt.alt, focalX: opt.focalX ?? 50, focalY: opt.focalY ?? 50, label: opt.label })
                        }
                        aria-label={`Rajaa ja kuvaa kuva ${i + 1}`}
                      >
                        Rajaa
                      </button>
                    )}
                    <button type="button" className={`${btn} text-error`} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Poista kuva ${i + 1} galleriasta`}>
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
        <>
          <Dropzone
            compact={items.length > 0}
            title={items.length ? "Lisää kuvia vetämällä ne tähän" : "Vedä kuvat tähän"}
            buttonLabel="Lataa kuvia"
            onFiles={(files) => void add(files)}
            testId={`${id}-dropzone`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="min-h-11 rounded-full border border-pine/30 bg-white px-4 font-medium text-pine hover:bg-pine hover:text-paper"
            >
              Valitse kirjastosta
            </button>
            <span className="text-sm text-ink-soft">
              {items.length} / {max} kuvaa
            </span>
          </div>
          <div className="mt-3">
            <UploadProgressList queue={queue} rejected={rejected} onDismiss={dismiss} />
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Galleriassa on enimmäismäärä kuvia ({max}).</p>
      )}

      <MediaPicker
        open={pickerOpen}
        multiple
        onClose={() => setPickerOpen(false)}
        title="Lisää kuvia galleriaan"
        options={options}
        onUploaded={onMediaChanged}
        onChoose={append}
      />
      <ImageDetailsDialog image={editing} onClose={() => setEditing(null)} onSaved={onMediaChanged} />
    </fieldset>
  );
}
