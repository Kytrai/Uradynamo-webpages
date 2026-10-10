"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { inputClass } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Dropzone, UploadProgressList } from "./Dropzone";
import { SafeImg } from "./SafeImg";
import type { UploadedMedia } from "./upload";
import { useUploadQueue } from "./useUploadQueue";

export type ImageOption = {
  ref: string;
  url: string;
  alt: string;
  label: string;
  focalX?: number;
  focalY?: number;
};

export const mediaOption = (m: UploadedMedia): ImageOption => ({
  ref: `media:${m.id}`,
  url: m.url,
  alt: m.alt,
  label: m.originalName || m.alt || "Kuva",
  focalX: m.focalX,
  focalY: m.focalY,
});

/**
 * Image library dialog: upload by drag & drop / paste / button, search, and
 * pick one image (or several, for galleries).
 */
export function MediaPicker({
  open,
  onClose,
  onChoose,
  options,
  onUploaded,
  multiple = false,
  current,
  title,
}: {
  open: boolean;
  onClose: () => void;
  onChoose: (refs: string[]) => void;
  options: ImageOption[];
  onUploaded: (m: UploadedMedia) => void;
  multiple?: boolean;
  current?: string;
  title: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"media" | "builtin">("media");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const singleUpload = useRef(false);

  const { queue, rejected, add, dismiss, busy } = useUploadQueue((item) => {
    onUploaded(item);
    const ref = `media:${item.id}`;
    if (!multiple && singleUpload.current) {
      singleUpload.current = false;
      onChoose([ref]);
      onClose();
      return;
    }
    setSelected((s) => (multiple ? [...s, ref] : [ref]));
  });

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setSelected([]);
      setQuery("");
      // Own photos first; the default photos when nothing has been uploaded yet.
      setTab(options.some((o) => o.ref.startsWith("media:")) ? "media" : "builtin");
    } else if (!open && d.open) d.close();
  }, [open, options, current]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter(
      (o) =>
        o.ref.startsWith(tab === "media" ? "media:" : "builtin:") &&
        (!q || o.label.toLowerCase().includes(q) || o.alt.toLowerCase().includes(q)),
    );
  }, [options, tab, query]);

  const pick = (ref: string) => {
    if (multiple) setSelected((s) => (s.includes(ref) ? s.filter((x) => x !== ref) : [...s, ref]));
    else {
      onChoose([ref]);
      onClose();
    }
  };

  const tabBtn = (key: "media" | "builtin", label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      onClick={() => setTab(key)}
      className="min-h-11 rounded-full px-4 text-[0.95rem] aria-selected:bg-pine aria-selected:text-paper"
    >
      {label}
    </button>
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={onClose}
      aria-label={title}
      className="m-auto h-[min(48rem,calc(100dvh-1rem))] w-[min(64rem,calc(100vw-1rem))] max-w-none rounded-2xl bg-paper p-0 backdrop:bg-ink/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="min-w-0 break-words font-sans text-lg font-semibold text-ink [overflow-wrap:anywhere]">{title}</h2>
          <button type="button" className="min-h-11 shrink-0 rounded-full px-4 hover:bg-paper-deep" onClick={onClose}>
            Sulje
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <Dropzone
            compact
            multiple={multiple}
            pasteTarget={open}
            title={multiple ? "Vedä uudet kuvat tähän" : "Vedä uusi kuva tähän"}
            buttonLabel={multiple ? "Lataa kuvia" : "Lataa kuva"}
            onFiles={(files) => {
              singleUpload.current = !multiple;
              setTab("media");
              void add(files);
            }}
            testId="picker-dropzone"
          />
          <div className="mt-3">
            <UploadProgressList queue={queue} rejected={rejected} onDismiss={dismiss} />
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="tablist" aria-label="Kuvalähde" className="flex gap-1 rounded-full border border-line bg-white/70 p-1">
              {tabBtn("media", "Omat kuvat")}
              {tabBtn("builtin", "Oletuskuvat")}
            </div>
            <label className="sm:w-72">
              <span className="sr-only">Hae kuvia</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hae nimellä tai kuvauksella" className={inputClass} />
            </label>
          </div>

          {visible.length === 0 ? (
            <p className="mt-8 text-center text-ink-soft">
              {tab === "media" ? "Ei vielä omia kuvia. Lataa kuva yllä." : "Ei hakua vastaavia kuvia."}
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((o) => {
                const isSelected = multiple ? selected.includes(o.ref) : o.ref === current;
                return (
                  <li key={o.ref}>
                    <button
                      type="button"
                      onClick={() => pick(o.ref)}
                      aria-pressed={isSelected}
                      className="group relative block w-full overflow-hidden rounded-xl border-2 border-transparent bg-white text-left aria-pressed:border-pine"
                    >
                      <span className="block aspect-[4/3] bg-paper-deep">
                        <SafeImg
                          src={o.url}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
                          style={{ objectPosition: `${o.focalX ?? 50}% ${o.focalY ?? 50}%` }}
                        />
                      </span>
                      {isSelected && (
                        <span aria-hidden="true" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-pine text-sm text-paper">
                          ✓
                        </span>
                      )}
                      <span className="block truncate px-2 py-1.5 text-sm">{o.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {multiple && (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <span className="min-w-0 break-words text-sm text-ink-soft">{selected.length ? `${selected.length} valittu` : "Valitse yksi tai useampi kuva"}</span>
            <button
              type="button"
              disabled={!selected.length || busy}
              onClick={() => {
                onChoose(selected);
                onClose();
              }}
              className={buttonClass("primary", "min-h-11 disabled:opacity-50")}
            >
              {busy ? "Ladataan…" : `Lisää valitut${selected.length ? ` (${selected.length})` : ""}`}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
