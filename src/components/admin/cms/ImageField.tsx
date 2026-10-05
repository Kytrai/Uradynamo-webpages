"use client";

import { useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/admin/ui";
import { uploadImage, type UploadedMedia } from "./upload";

export type ImageOption = { ref: string; url: string; alt: string; label: string };

/**
 * Shows the chosen image and lets the editor pick another one from the media
 * library (or the built-in photos), or upload a new one.
 */
export function ImageField({
  id,
  label,
  value,
  onChange,
  options,
  onUploaded,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (ref: string) => void;
  options: ImageOption[];
  onUploaded: (m: UploadedMedia) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alt, setAlt] = useState("");
  const current = options.find((o) => o.ref === value);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const item = await uploadImage(file, alt);
      onUploaded(item);
      onChange(`media:${item.id}`);
      setAlt("");
      dialog.current?.close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <p id={`${id}-label`} className={labelClass}>
        {label}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="h-24 w-36 overflow-hidden rounded-xl border border-line bg-paper-deep">
          {current?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.url} alt={current.alt} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-sm text-ink-soft">Ei kuvaa</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="min-h-11 rounded-full border border-pine/30 px-4 font-medium text-pine hover:bg-pine hover:text-paper"
            onClick={() => dialog.current?.showModal()}
            aria-describedby={`${id}-label`}
          >
            Vaihda kuva
          </button>
          {current && <span className="max-w-xs truncate text-sm text-ink-soft">{current.label}</span>}
        </div>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby={`${id}-dialog-title`}
        className="m-auto w-[min(56rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 backdrop:bg-ink/40"
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between border-b border-line p-4">
            <h2 id={`${id}-dialog-title`} className="font-sans text-lg font-semibold text-ink">
              Valitse kuva
            </h2>
            <button type="button" className="min-h-11 rounded-full px-4" onClick={() => dialog.current?.close()}>
              Sulje
            </button>
          </div>
          <div className="overflow-y-auto p-4">
            <div className="mb-6 rounded-xl border border-dashed border-ink/25 p-4">
              <p className="mb-3 font-medium">Lataa uusi kuva</p>
              <label htmlFor={`${id}-alt`} className={labelClass}>
                Kuvan kuvaus näkövammaisille (alt-teksti)
              </label>
              <input id={`${id}-alt`} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} className={inputClass} placeholder="Esim. Johanna ohjaa asiakasta kuntosalilla" />
              <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-pine px-5 font-semibold text-paper">
                {uploading ? "Ladataan…" : "Valitse tiedosto"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={uploading} />
              </label>
              <p className="mt-2 text-sm text-ink-soft">JPEG, PNG tai WebP. Kuva pienennetään automaattisesti.</p>
              {error && (
                <p role="alert" className="mt-2 text-error">
                  {error}
                </p>
              )}
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {options.map((o) => (
                <li key={o.ref}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(o.ref);
                      dialog.current?.close();
                    }}
                    aria-pressed={o.ref === value}
                    className="block w-full overflow-hidden rounded-xl border-2 border-transparent text-left aria-pressed:border-pine"
                  >
                    <span className="block aspect-[4/3] bg-paper-deep">
                      {o.url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                      )}
                    </span>
                    <span className="block truncate px-1 py-1 text-sm">{o.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </dialog>
    </div>
  );
}
