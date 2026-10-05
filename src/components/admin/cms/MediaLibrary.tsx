"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { deleteMediaAction } from "@/app/admin/(panel)/content-actions";
import { inputClass } from "@/components/admin/ui";
import { Dropzone, UploadProgressList } from "./Dropzone";
import { ImageDetailsDialog, type EditableImage } from "./ImageDetailsDialog";
import type { UploadedMedia } from "./upload";
import { useUploadQueue } from "./useUploadQueue";

type Item = UploadedMedia & { usedOn: string[] };

const fmtDate = (iso: string) => new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki" }).format(new Date(iso));

/** Image library: drop many photos at once, see where each is used, edit description and crop. */
export function MediaLibrary({ items: initial }: { items: Item[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [onlyMissingAlt, setOnlyMissingAlt] = useState(false);
  const [editing, setEditing] = useState<EditableImage | null>(null);

  const upsert = (m: UploadedMedia) =>
    setItems((list) =>
      list.some((x) => x.id === m.id)
        ? list.map((x) => (x.id === m.id ? { ...x, ...m } : x))
        : [{ ...m, usedOn: [] }, ...list],
    );

  const { queue, rejected, add, dismiss } = useUploadQueue(upsert);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!onlyMissingAlt || !i.alt) &&
        (!q || i.originalName.toLowerCase().includes(q) || i.alt.toLowerCase().includes(q)),
    );
  }, [items, query, onlyMissingAlt]);
  const missingAlt = items.filter((i) => !i.alt).length;

  return (
    <>
      <Dropzone
        pasteTarget
        title="Vedä kuvat tähän"
        buttonLabel="Valitse kuvat koneelta"
        hint="Voit valita tai vetää useita kuvia kerralla. JPEG, PNG tai WebP – kuvat pienennetään ja optimoidaan automaattisesti, ja niistä poistetaan sijaintitiedot."
        onFiles={(files) => void add(files)}
        testId="library-dropzone"
      />
      <div className="mt-3">
        <UploadProgressList queue={queue} rejected={rejected} onDismiss={dismiss} />
      </div>

      <div className="mb-4 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-ink-soft" aria-live="polite">
          {items.length} kuvaa{missingAlt ? ` · ${missingAlt} ilman kuvausta` : ""}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {missingAlt > 0 && (
            <label className="flex min-h-11 items-center gap-2 text-[0.95rem]">
              <input type="checkbox" checked={onlyMissingAlt} onChange={(e) => setOnlyMissingAlt(e.target.checked)} className="h-5 w-5 accent-[var(--color-pine)]" />
              Näytä vain ilman kuvausta
            </label>
          )}
          <label className="sm:w-72">
            <span className="sr-only">Hae kuvia</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hae nimellä tai kuvauksella" className={inputClass} />
          </label>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-ink-soft">Ei vielä ladattuja kuvia. Sivustolla käytetään oletuskuvia, kunnes vaihdat ne.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visible.map((item) => (
            <li key={item.id} className="overflow-hidden rounded-2xl border border-line bg-white/80">
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    id: item.id,
                    url: item.url,
                    alt: item.alt,
                    focalX: item.focalX,
                    focalY: item.focalY,
                    label: item.originalName || "Kuva",
                    width: item.width,
                    height: item.height,
                    usedOn: item.usedOn,
                  })
                }
                className="group block w-full text-left"
                aria-label={`Muokkaa kuvaa ${item.originalName || item.alt || ""}`}
              >
                <span className="block aspect-[4/3] overflow-hidden bg-paper-deep">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.url}
                    alt={item.alt}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    style={{ objectPosition: `${item.focalX}% ${item.focalY}%` }}
                  />
                </span>
                <span className="block space-y-1.5 p-4">
                  <span className="block truncate font-medium">{item.originalName || "Kuva"}</span>
                  <span className={`block truncate text-sm ${item.alt ? "text-ink-soft" : "text-rose-text"}`}>
                    {item.alt || "Kuvaus puuttuu"}
                  </span>
                  <span className="block text-sm text-ink-soft">
                    {item.usedOn.length ? `Käytössä: ${item.usedOn.join(", ")}` : "Ei käytössä"} · {fmtDate(item.createdAt)}
                  </span>
                  <span className="mt-2 inline-flex min-h-10 items-center rounded-full border border-pine/30 px-4 text-sm font-medium text-pine group-hover:bg-pine group-hover:text-paper">
                    Muokkaa
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ImageDetailsDialog
        image={editing}
        onClose={() => setEditing(null)}
        onSaved={(m) => {
          upsert(m);
          router.refresh();
        }}
        onDelete={async (id) => {
          const r = await deleteMediaAction({ id });
          if (r.ok) setItems((list) => list.filter((x) => x.id !== id));
          return r;
        }}
      />
    </>
  );
}
