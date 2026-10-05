"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteMediaAction, updateAltAction } from "@/app/admin/(panel)/content-actions";
import { inputClass, labelClass } from "@/components/admin/ui";
import { uploadImage, type UploadedMedia } from "./upload";

type Item = UploadedMedia & { usedOn: string[] };

const fmtDate = (iso: string) => new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki" }).format(new Date(iso));

export function MediaLibrary({ items }: { items: Item[] }) {
  const router = useRouter();
  const [alt, setAlt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      await uploadImage(file, alt);
      setAlt("");
      setMessage({ ok: true, text: "Kuva ladattu." });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <section className="mb-8 rounded-2xl border border-dashed border-ink/25 bg-white/70 p-5">
        <h2 className="mb-3 font-sans text-lg font-semibold text-ink">Lataa uusi kuva</h2>
        <label htmlFor="new-alt" className={labelClass}>
          Kuvan kuvaus näkövammaisille (alt-teksti)
        </label>
        <input id="new-alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} className={`${inputClass} max-w-xl`} />
        <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-pine px-5 font-semibold text-paper">
          {uploading ? "Ladataan…" : "Valitse kuva"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={uploading} />
        </label>
        <p className="mt-2 text-sm text-ink-soft">JPEG, PNG tai WebP. Vähintään 200 × 200 pikseliä.</p>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={`mt-2 ${message.ok ? "text-pine" : "text-error"}`}>
            {message.text}
          </p>
        )}
      </section>

      {items.length === 0 ? (
        <p className="text-ink-soft">Ei vielä ladattuja kuvia. Sivustolla käytetään oletuskuvia, kunnes vaihdat ne.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <MediaCard key={item.id} item={item} onChanged={() => router.refresh()} />
          ))}
        </ul>
      )}
    </>
  );
}

function MediaCard({ item, onChanged }: { item: Item; onChanged: () => void }) {
  const [alt, setAlt] = useState(item.alt);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-white/70">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={item.url} alt={item.alt} className="aspect-[4/3] w-full bg-paper-deep object-cover" loading="lazy" />
      <div className="space-y-3 p-4">
        <p className="truncate font-medium" title={item.originalName}>
          {item.originalName || "Kuva"}
        </p>
        <p className="text-sm text-ink-soft">
          Ladattu {fmtDate(item.createdAt)} · {item.width} × {item.height}
        </p>
        <p className="text-sm">{item.usedOn.length ? `Käytössä: ${item.usedOn.join(", ")}` : "Ei käytössä sivuilla"}</p>
        <div>
          <label htmlFor={`alt-${item.id}`} className="mb-1 block text-sm font-medium">
            Alt-teksti
          </label>
          <div className="flex gap-2">
            <input id={`alt-${item.id}`} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} className={`${inputClass} min-w-0 flex-1`} />
            <button
              type="button"
              className="min-h-12 rounded-full border border-ink/15 px-4 text-sm"
              onClick={async () => {
                const r = await updateAltAction({ id: item.id, alt });
                setMsg({ ok: r.ok, text: r.message });
              }}
            >
              Tallenna
            </button>
          </div>
        </div>
        <button
          type="button"
          className="min-h-10 text-sm text-error underline disabled:opacity-40"
          disabled={item.usedOn.length > 0}
          title={item.usedOn.length ? "Kuvaa käytetään sivuilla" : undefined}
          onClick={async () => {
            if (!window.confirm("Poistetaanko kuva pysyvästi?")) return;
            const r = await deleteMediaAction({ id: item.id });
            setMsg({ ok: r.ok, text: r.message });
            if (r.ok) onChanged();
          }}
        >
          Poista kuva
        </button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-pine" : "text-error"}`}>
            {msg.text}
          </p>
        )}
      </div>
    </li>
  );
}
