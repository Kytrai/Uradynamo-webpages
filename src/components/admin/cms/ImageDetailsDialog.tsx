"use client";

import { useEffect, useId, useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Dropzone } from "./Dropzone";
import { FocalPointEditor } from "./FocalPointEditor";
import { replaceImage, saveMediaDetails, type UploadedMedia } from "./upload";

export type EditableImage = {
  id: string;
  url: string;
  alt: string;
  focalX: number;
  focalY: number;
  label: string;
  width?: number;
  height?: number;
  createdAt?: string;
  usedOn?: string[];
};

/** Edit an uploaded image: description (alt), focal point, replace file, delete. */
export function ImageDetailsDialog({
  image,
  onClose,
  onSaved,
  onDelete,
}: {
  image: EditableImage | null;
  onClose: () => void;
  onSaved: (m: UploadedMedia) => void;
  onDelete?: (id: string) => Promise<{ ok: boolean; message: string }>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const altId = useId();
  const [alt, setAlt] = useState("");
  const [focal, setFocal] = useState({ x: 50, y: 50 });
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [replaceProgress, setReplaceProgress] = useState<number | null>(null);

  // Load the form when a different image is opened (render-time reset).
  const [loadedFor, setLoadedFor] = useState<EditableImage | null>(null);
  if (image !== loadedFor) {
    setLoadedFor(image);
    if (image) {
      setAlt(image.alt);
      setFocal({ x: image.focalX, y: image.focalY });
      setUrl(image.url);
      setStatus(null);
      setReplaceProgress(null);
    }
  }

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (image && !d.open) d.showModal();
    else if (!image && d.open) d.close();
  }, [image]);

  if (!image) return <dialog ref={dialog} className="hidden" />;

  async function save() {
    setSaving(true);
    try {
      const updated = await saveMediaDetails(image!.id, { alt, focalX: focal.x, focalY: focal.y });
      onSaved(updated);
      onClose();
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function replace(files: File[]) {
    setStatus(null);
    setReplaceProgress(0);
    try {
      const updated = await replaceImage(image!.id, files[0], setReplaceProgress);
      setUrl(updated.url);
      setFocal({ x: updated.focalX, y: updated.focalY });
      onSaved({ ...updated, alt });
      setStatus({ ok: true, text: "Tiedosto vaihdettu. Uusi kuva näkyy kaikkialla, missä kuvaa käytetään." });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setReplaceProgress(null);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={onClose}
      aria-label={`Muokkaa kuvaa ${image.label}`}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(60rem,calc(100vw-1rem))] max-w-none rounded-2xl bg-paper p-0 backdrop:bg-ink/50"
    >
      <div className="flex max-h-[calc(100dvh-1rem)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="truncate font-sans text-lg font-semibold text-ink">Muokkaa kuvaa</h2>
          <button type="button" className="min-h-11 rounded-full px-4 hover:bg-paper-deep" onClick={onClose}>
            Sulje
          </button>
        </div>
        <div className="min-h-0 space-y-6 overflow-y-auto p-4 sm:p-6">
          <FocalPointEditor src={url} focalX={focal.x} focalY={focal.y} onChange={(x, y) => setFocal({ x, y })} />

          <div>
            <label htmlFor={altId} className={labelClass}>
              Kuvan kuvaus (alt-teksti)
            </label>
            <textarea
              id={altId}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="Esim. Johanna ohjaa asiakasta kuntosalilla"
              className={`${inputClass} py-2.5`}
            />
            <p className="mt-1.5 text-sm text-ink-soft">
              Lyhyt kuvaus siitä, mitä kuvassa näkyy. Ruudunlukijat lukevat sen näkövammaisille, ja se auttaa myös hakukoneita.
            </p>
          </div>

          <details className="rounded-xl border border-line bg-white/70 p-4">
            <summary className="cursor-pointer font-medium">Vaihda kuvatiedosto</summary>
            <p className="mb-3 mt-2 text-sm text-ink-soft">
              Uusi tiedosto korvaa kuvan kaikilla sivuilla, joilla sitä käytetään.
            </p>
            {replaceProgress !== null ? (
              <div role="progressbar" aria-label="Ladataan uutta tiedostoa" aria-valuemin={0} aria-valuemax={100} aria-valuenow={replaceProgress} className="h-2 overflow-hidden rounded-full bg-paper-deep">
                <div className="h-full bg-rose transition-[width]" style={{ width: `${replaceProgress}%` }} />
              </div>
            ) : (
              <Dropzone compact multiple={false} title="Vedä uusi tiedosto tähän" buttonLabel="Valitse tiedosto" onFiles={replace} />
            )}
          </details>

          {(image.width || image.usedOn) && (
            <dl className="grid gap-x-6 gap-y-1 text-sm text-ink-soft sm:grid-cols-2">
              {image.width && (
                <div>
                  <dt className="inline">Koko: </dt>
                  <dd className="inline">
                    {image.width} × {image.height} px
                  </dd>
                </div>
              )}
              {image.usedOn && (
                <div>
                  <dt className="inline">Käytössä: </dt>
                  <dd className="inline">{image.usedOn.length ? image.usedOn.join(", ") : "ei millään sivulla"}</dd>
                </div>
              )}
            </dl>
          )}

          {status && (
            <p role={status.ok ? "status" : "alert"} className={status.ok ? "text-pine" : "text-error"}>
              {status.text}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          {onDelete ? (
            <button
              type="button"
              disabled={!!image.usedOn?.length}
              title={image.usedOn?.length ? "Vaihda kuva ensin sivuilta" : undefined}
              onClick={async () => {
                if (!window.confirm("Poistetaanko kuva pysyvästi?")) return;
                const r = await onDelete(image.id);
                if (r.ok) onClose();
                else setStatus({ ok: false, text: r.message });
              }}
              className="min-h-11 rounded-full px-4 text-error underline disabled:no-underline disabled:opacity-40"
            >
              {image.usedOn?.length ? "Käytössä olevaa kuvaa ei voi poistaa" : "Poista kuva"}
            </button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onClose} className={buttonClass("secondary", "min-h-11")}>
              Peruuta
            </button>
            <button type="button" onClick={save} disabled={saving} className={buttonClass("primary", "min-h-11 disabled:opacity-60")}>
              {saving ? "Tallennetaan…" : "Tallenna"}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
