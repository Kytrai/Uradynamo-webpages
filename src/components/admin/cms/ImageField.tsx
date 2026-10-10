"use client";

import { useState } from "react";
import { labelClass } from "@/components/admin/ui";
import { ImageDetailsDialog, type EditableImage } from "./ImageDetailsDialog";
import { MediaPicker, type ImageOption } from "./MediaPicker";
import { SafeImg } from "./SafeImg";
import { uploadImage, type UploadedMedia } from "./upload";

export type { ImageOption };

/**
 * One image slot on a page. Drop a photo straight onto it, or open the image
 * library to pick one. Uploaded images can be described (alt text) and their
 * focal point set ("Rajaa"), which controls cropping in every layout.
 */
export function ImageField({
  id,
  label,
  value,
  defaultValue,
  onChange,
  options,
  onMediaChanged,
}: {
  id: string;
  label: string;
  value: string;
  defaultValue?: string;
  onChange: (ref: string) => void;
  options: ImageOption[];
  onMediaChanged: (m: UploadedMedia) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<EditableImage | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const current = options.find((o) => o.ref === value);
  const isOwn = value.startsWith("media:");

  async function uploadAndUse(file: File) {
    setError(null);
    setProgress(0);
    try {
      const item = await uploadImage(file, "", setProgress);
      onMediaChanged(item);
      onChange(`media:${item.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  const edit = () =>
    current &&
    setEditing({
      id: value.slice(6),
      url: current.url,
      alt: current.alt,
      focalX: current.focalX ?? 50,
      focalY: current.focalY ?? 50,
      label: current.label,
    });

  const smallBtn = "min-h-11 rounded-full border border-pine/30 bg-white px-4 text-[0.95rem] font-medium text-pine hover:bg-pine hover:text-paper";

  return (
    <div>
      <p id={`${id}-label`} className={labelClass}>
        {label}
      </p>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,18rem)_1fr] sm:items-start">
        <div
          role="group"
          aria-labelledby={`${id}-label`}
          data-testid={`${id}-drop`}
          onDragOver={(e) => {
            if (![...e.dataTransfer.types].includes("Files")) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const file = e.dataTransfer.files[0];
            if (file) void uploadAndUse(file);
          }}
          className={`relative aspect-[16/10] overflow-hidden rounded-xl border-2 ${over ? "border-dashed border-pine" : "border-transparent"} bg-paper-deep`}
        >
          {current?.url ? (
            <SafeImg
              src={current.url}
              alt={current.alt}
              className="h-full w-full object-cover"
              style={{ objectPosition: `${current.focalX ?? 50}% ${current.focalY ?? 50}%` }}
            />
          ) : (
            <span className="flex h-full items-center justify-center p-4 text-center text-sm text-ink-soft">
              Ei kuvaa. Vedä kuva tähän tai valitse kirjastosta.
            </span>
          )}
          {(over || progress !== null) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-pine/75 p-4 text-paper">
              {progress !== null ? (
                <>
                  <span className="font-semibold">Ladataan… {progress} %</span>
                  <div role="progressbar" aria-label="Kuvan lataus" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-1.5 w-3/4 overflow-hidden rounded-full bg-paper/30">
                    <div className="h-full bg-paper transition-[width]" style={{ width: `${progress}%` }} />
                  </div>
                </>
              ) : (
                <span className="font-semibold">Pudota kuva tähän</span>
              )}
            </div>
          )}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPickerOpen(true)} className={smallBtn}>
              {current?.url ? "Vaihda kuva" : "Valitse kuva"}
            </button>
            {isOwn && current && (
              <button type="button" onClick={edit} className={smallBtn}>
                Rajaa ja kuvaa
              </button>
            )}
            {defaultValue && value !== defaultValue && (
              <button type="button" onClick={() => onChange(defaultValue)} className="min-h-11 rounded-full px-3 text-[0.95rem] text-ink-soft underline">
                Palauta oletuskuva
              </button>
            )}
          </div>
          {current && <p className="break-words text-sm text-ink-soft [overflow-wrap:anywhere]">{current.label}</p>}
          {isOwn && current && !current.alt && (
            <p className="text-sm text-rose-text">
              Kuvaus puuttuu. Lisää lyhyt kuvaus kohdasta &quot;Rajaa ja kuvaa&quot;.
            </p>
          )}
          {!isOwn && current && <p className="text-sm text-ink-soft">Vinkki: vedä oma kuva vasemmalle korvataksesi oletuskuvan.</p>}
          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}
        </div>
      </div>

      <MediaPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={`Valitse kuva: ${label}`}
        options={options}
        current={value}
        onUploaded={onMediaChanged}
        onChoose={(refs) => onChange(refs[0])}
      />
      <ImageDetailsDialog image={editing} onClose={() => setEditing(null)} onSaved={onMediaChanged} />
    </div>
  );
}
