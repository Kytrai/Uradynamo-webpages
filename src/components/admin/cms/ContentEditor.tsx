"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { publishContentAction, restoreRevisionAction, saveContentAction } from "@/app/admin/(panel)/content-actions";
import { buttonClass } from "@/components/ui/ButtonLink";
import type { Fields } from "@/lib/cms/fields";
import type { Revision } from "@/lib/cms/store";
import { FieldEditor, type EditorContext } from "./FieldEditor";
import { mediaOption, type ImageOption } from "./MediaPicker";
import { videoOption, type VideoOption } from "./VideosField";

type Status = "saved" | "unsaved" | "saving" | "error";

const fmt = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("fi-FI", {
        timeZone: "Europe/Helsinki",
        day: "numeric",
        month: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso))
    : "";

const actionLabels: Record<Revision["action"], string> = { save: "Tallennettu", publish: "Julkaistu", restore: "Palautettu" };

const AUTOSAVE_MS = 2500;

export function ContentEditor(props: {
  pageKey: string;
  label: string;
  publicPath: string;
  fields: Fields;
  initialContent: Record<string, unknown>;
  initialVersion: number;
  initialHasUnpublished: boolean;
  publishedAt: string | null;
  neverPublished: boolean;
  revisions: Revision[];
  imageOptions: ImageOption[];
  videoOptions: VideoOption[];
  defaults: Record<string, unknown>;
}) {
  const [content, setContent] = useState(props.initialContent);
  const [status, setStatus] = useState<Status>("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hasUnpublished, setHasUnpublished] = useState(props.initialHasUnpublished);
  const [publishedAt, setPublishedAt] = useState(props.publishedAt);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [imageOptions, setImageOptions] = useState(props.imageOptions);
  const [videoOptions, setVideoOptions] = useState(props.videoOptions);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const version = useRef(props.initialVersion);
  const latest = useRef(content);
  const dirty = useRef(false);
  const saving = useRef<Promise<boolean> | null>(null);

  const save = useCallback(
    async (revision: boolean): Promise<boolean> => {
      // Serialise saves so versions never race.
      while (saving.current) await saving.current;
      if (!dirty.current && !revision) return true;
      const run = (async () => {
        setStatus("saving");
        const snapshot = latest.current;
        const result = await saveContentAction({ key: props.pageKey, content: snapshot, version: version.current, revision });
        if (result.ok) {
          version.current = result.version;
          if (latest.current === snapshot) dirty.current = false;
          setStatus(dirty.current ? "unsaved" : "saved");
          setSavedAt(result.savedAt);
          setErrors({});
          setHasUnpublished(true);
          return true;
        }
        setStatus("error");
        setMessage(result.message);
        if (result.issues) setErrors(Object.fromEntries(result.issues.map((i) => [i.path, i.message])));
        return false;
      })();
      saving.current = run;
      try {
        return await run;
      } finally {
        saving.current = null;
      }
    },
    [props.pageKey],
  );

  // Autosave the draft (never publishes).
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => void save(false), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [content, save]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const update = (key: string, value: unknown) => {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    dirty.current = true;
    setStatus("unsaved");
    setMessage(null);
    setContent(next);
  };

  async function onSave() {
    setBusy(true);
    dirty.current = true;
    if (await save(true)) setMessage("Luonnos tallennettu. Muutokset eivät vielä näy sivustolla.");
    setBusy(false);
  }

  async function onPreview() {
    const tab = window.open("about:blank", "_blank");
    const ok = await save(false);
    const url = `/admin/esikatselu/${props.pageKey}`;
    if (ok && tab) tab.location.href = url;
    else if (ok) router.push(url);
    else tab?.close();
  }

  async function onPublish() {
    setBusy(true);
    setMessage(null);
    if (dirty.current && !(await save(true))) {
      setBusy(false);
      return;
    }
    const result = await publishContentAction({ key: props.pageKey });
    setBusy(false);
    if (result.ok) {
      setHasUnpublished(false);
      setPublishedAt(result.publishedAt ?? new Date().toISOString());
      setMessage("Julkaistu! Muutokset näkyvät nyt sivustolla.");
    } else {
      setStatus("error");
      setMessage(result.message);
    }
  }

  async function onRestore(id: number) {
    if (!window.confirm("Palautetaanko tämä versio luonnokseksi? Nykyinen luonnos korvataan (se jää versiohistoriaan, jos se on tallennettu).")) return;
    const result = await restoreRevisionAction({ key: props.pageKey, revisionId: id });
    if (result.ok) {
      dirty.current = false;
      window.location.reload();
    } else setMessage(result.message);
  }

  const ctx: EditorContext = {
    errors,
    imageOptions,
    defaults: props.defaults,
    onMediaChanged: (m) =>
      setImageOptions((opts) => {
        const opt = mediaOption(m);
        return opts.some((o) => o.ref === opt.ref) ? opts.map((o) => (o.ref === opt.ref ? opt : o)) : [opt, ...opts];
      }),
    videoOptions,
    onVideoUploaded: (v) =>
      setVideoOptions((opts) => {
        const opt = videoOption(v);
        return opts.some((o) => o.ref === opt.ref) ? opts : [opt, ...opts];
      }),
  };

  const statusText =
    status === "saving"
      ? "Tallennetaan…"
      : status === "unsaved"
        ? "Tallentamattomia muutoksia"
        : status === "error"
          ? "Tallennus epäonnistui"
          : savedAt
            ? `Tallennettu ${fmt(savedAt)}`
            : "Tallennettu";

  return (
    <div className="grid gap-8 xl:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <div className="sticky top-16 z-10 -mx-4 mb-6 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:top-0">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-[1.375rem] leading-tight sm:text-[2rem]">{props.label}</h1>
              <p className="mt-1 flex flex-wrap gap-x-3 text-sm" aria-live="polite">
                <span className={status === "error" ? "text-error" : status === "unsaved" ? "text-rose-text" : "text-ink-soft"}>
                  {statusText}
                </span>
                <span className="text-ink-soft">
                  {hasUnpublished
                    ? "· Luonnoksessa julkaisemattomia muutoksia"
                    : publishedAt
                      ? `· Julkaistu ${fmt(publishedAt)}`
                      : "· Sivustolla näkyy oletussisältö"}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={onSave} disabled={busy} className={buttonClass("secondary", "min-h-11 max-sm:min-h-10 max-sm:flex-1 max-sm:px-3 max-sm:text-sm disabled:opacity-60")}>
                Tallenna
              </button>
              <button type="button" onClick={onPreview} disabled={busy} className={buttonClass("secondary", "min-h-11 max-sm:min-h-10 max-sm:flex-1 max-sm:px-3 max-sm:text-sm disabled:opacity-60")}>
                Esikatsele
              </button>
              <button type="button" onClick={onPublish} disabled={busy} className={buttonClass("primary", "min-h-11 max-sm:min-h-10 max-sm:flex-1 max-sm:px-3 max-sm:text-sm disabled:opacity-60")}>
                {busy ? "Odota…" : "Julkaise"}
              </button>
            </div>
          </div>
          {message && (
            <p role={status === "error" ? "alert" : "status"} className={`mt-2 ${status === "error" ? "text-error" : "text-pine"}`}>
              {message}
            </p>
          )}
        </div>

        <div className="space-y-6">
          {Object.entries(props.fields).map(([key, field]) => (
            <FieldEditor key={key} field={field} path={key} value={content[key]} onChange={(v) => update(key, v)} ctx={ctx} />
          ))}
        </div>
      </div>

      <aside className="space-y-6">
        <section className="rounded-2xl border border-line bg-white/70 p-5">
          <h2 className="font-sans text-base font-semibold text-ink">Sivu sivustolla</h2>
          <Link href={props.publicPath} target="_blank" className="mt-2 inline-block text-pine underline">
            Avaa julkaistu sivu ↗
          </Link>
          <p className="mt-3 text-sm text-ink-soft">
            Muutokset tallentuvat luonnokseksi automaattisesti. Ne näkyvät sivustolla vasta, kun painat Julkaise.
          </p>
        </section>
        <section className="rounded-2xl border border-line bg-white/70 p-5">
          <h2 className="font-sans text-base font-semibold text-ink">Versiohistoria</h2>
          {props.revisions.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Ei aiempia versioita.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {props.revisions.map((r) => (
                <li key={r.id} className="text-sm">
                  <p>
                    <span className="font-medium">{actionLabels[r.action]}</span> {fmt(r.createdAt)}
                  </p>
                  <p className="truncate text-ink-soft">{r.createdByEmail}</p>
                  <button type="button" className="mt-1 min-h-9 text-pine underline" onClick={() => onRestore(r.id)}>
                    Palauta tämä versio
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </div>
  );
}
