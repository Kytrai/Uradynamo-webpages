"use client";

import { inputClass, labelClass } from "@/components/admin/ui";
import type { Field } from "@/lib/cms/fields";
import { GalleryField, type GalleryItem } from "./GalleryField";
import { ImageField, type ImageOption } from "./ImageField";
import { RichTextEditor } from "./RichTextEditor";
import type { UploadedMedia, UploadedVideo } from "./upload";
import { VideosField, type VideoItem, type VideoOption } from "./VideosField";

export type EditorContext = {
  errors: Record<string, string>;
  imageOptions: ImageOption[];
  /** Adds or updates an image in the editor's image list (upload, alt, focal point). */
  onMediaChanged: (m: UploadedMedia) => void;
  /** The page's default content, e.g. for "restore default image". */
  defaults: Record<string, unknown>;
  videoOptions: VideoOption[];
  /** Adds an uploaded video to the editor's video list. */
  onVideoUploaded: (v: UploadedVideo) => void;
};

/** Value at a dotted path ("hero.image", "items.0.title") in an object. */
function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

const fid = (path: string) => `f-${path.replace(/[^a-zA-Z0-9]/g, "-")}`;

function Help({ text, id }: { text?: string; id: string }) {
  return text ? (
    <p id={id} className="mt-1.5 text-sm text-ink-soft">
      {text}
    </p>
  ) : null;
}

function ErrorText({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="mt-1.5 text-sm text-error">
      {message}
    </p>
  ) : null;
}

function move<T>(arr: T[], from: number, to: number): T[] {
  const copy = [...arr];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

const smallBtn = "min-h-10 rounded-full border border-ink/15 px-3 text-sm hover:bg-paper-deep disabled:opacity-40";

export function FieldEditor({
  field,
  path,
  value,
  onChange,
  ctx,
}: {
  field: Field;
  path: string;
  value: unknown;
  onChange: (v: unknown) => void;
  ctx: EditorContext;
}) {
  const id = fid(path);
  const error = ctx.errors[path];
  const helpId = `${id}-help`;

  switch (field.type) {
    case "text":
      return (
        <div>
          <label htmlFor={id} className={labelClass}>
            {field.label}
          </label>
          <input
            id={id}
            type={field.format === "url" ? "url" : field.format === "email" ? "email" : field.format === "phone" ? "tel" : "text"}
            value={(value as string) ?? ""}
            maxLength={field.max ?? 200}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={field.help ? helpId : undefined}
            aria-invalid={error ? true : undefined}
            className={inputClass}
          />
          <Help text={field.help} id={helpId} />
          <ErrorText message={error} />
        </div>
      );
    case "textarea":
      return (
        <div>
          <label htmlFor={id} className={labelClass}>
            {field.label}
          </label>
          <textarea
            id={id}
            value={(value as string) ?? ""}
            rows={field.rows ?? 4}
            maxLength={field.max ?? 2000}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={field.help ? helpId : undefined}
            aria-invalid={error ? true : undefined}
            className={`${inputClass} py-2.5`}
          />
          <Help text={field.help} id={helpId} />
          <ErrorText message={error} />
        </div>
      );
    case "select":
      return (
        <div>
          <label htmlFor={id} className={labelClass}>
            {field.label}
          </label>
          <select
            id={id}
            value={(value as string) || field.default}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={field.help ? helpId : undefined}
            aria-invalid={error ? true : undefined}
            className={inputClass}
          >
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <Help text={field.help} id={helpId} />
          <ErrorText message={error} />
        </div>
      );
    case "richtext":
      return (
        <div>
          <p id={`${id}-label`} className={labelClass}>
            {field.label}
          </p>
          <RichTextEditor id={id} labelledBy={`${id}-label`} value={(value as string) ?? ""} onChange={onChange} />
          <Help text={field.help} id={helpId} />
          <ErrorText message={error} />
        </div>
      );
    case "image":
      return (
        <div>
          <ImageField
            id={id}
            label={field.label}
            value={(value as string) ?? ""}
            defaultValue={typeof at(ctx.defaults, path) === "string" ? (at(ctx.defaults, path) as string) : undefined}
            onChange={onChange}
            options={ctx.imageOptions}
            onMediaChanged={ctx.onMediaChanged}
          />
          <Help text={field.help} id={helpId} />
          <ErrorText message={error} />
        </div>
      );
    case "gallery":
      return (
        <div>
          <GalleryField
            id={id}
            label={field.label}
            help={field.help}
            max={field.max}
            value={(value as GalleryItem[]) ?? []}
            onChange={onChange}
            options={ctx.imageOptions}
            onMediaChanged={ctx.onMediaChanged}
          />
          <ErrorText message={error} />
        </div>
      );
    case "videos":
      return (
        <div>
          <VideosField
            id={id}
            label={field.label}
            help={field.help}
            max={field.max}
            value={(value as VideoItem[]) ?? []}
            onChange={onChange}
            videoOptions={ctx.videoOptions}
            imageOptions={ctx.imageOptions}
            onVideoUploaded={ctx.onVideoUploaded}
            onMediaChanged={ctx.onMediaChanged}
          />
          <ErrorText message={error ?? Object.entries(ctx.errors).find(([k]) => k.startsWith(`${path}.`))?.[1]} />
        </div>
      );
    case "stringList": {
      const items = (value as string[]) ?? [];
      return (
        <fieldset className="min-w-0">
          <legend className={labelClass}>{field.label}</legend>
          <ul className="space-y-2">
            {items.map((item, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <label htmlFor={`${id}-${i}`} className="sr-only">
                  {field.itemLabel} {i + 1}
                </label>
                <input
                  id={`${id}-${i}`}
                  value={item}
                  maxLength={200}
                  onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
                  className={`${inputClass} min-w-0 flex-1`}
                />
                <button type="button" className={smallBtn} disabled={i === 0} onClick={() => onChange(move(items, i, i - 1))} aria-label={`Siirrä ylös: ${field.itemLabel} ${i + 1}`}>
                  ↑
                </button>
                <button type="button" className={smallBtn} disabled={i === items.length - 1} onClick={() => onChange(move(items, i, i + 1))} aria-label={`Siirrä alas: ${field.itemLabel} ${i + 1}`}>
                  ↓
                </button>
                <button type="button" className={smallBtn} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Poista ${field.itemLabel} ${i + 1}`}>
                  Poista
                </button>
              </li>
            ))}
          </ul>
          {items.length < (field.max ?? 20) && (
            <button type="button" className={`${smallBtn} mt-2`} onClick={() => onChange([...items, ""])}>
              + Lisää {field.itemLabel.toLowerCase()}
            </button>
          )}
          <Help text={field.help} id={helpId} />
        </fieldset>
      );
    }
    case "list": {
      const items = (value as Record<string, unknown>[]) ?? [];
      const empty = () =>
        Object.fromEntries(
          Object.entries(field.fields).map(([k, f]) => [k, f.type === "stringList" || f.type === "list" || f.type === "gallery" || f.type === "videos" ? [] : ""]),
        );
      return (
        <fieldset className="min-w-0">
          <legend className={labelClass}>{field.label}</legend>
          <ol className="space-y-3">
            {items.map((item, i) => (
              <li key={i} className="min-w-0 rounded-xl border border-line bg-paper/60 p-4 [overflow-wrap:anywhere]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">
                    {field.itemLabel} {i + 1}
                    {typeof item.title === "string" && item.title && <span className="font-normal text-ink-soft"> · {item.title}</span>}
                    {Object.entries(field.fields).map(([k, f]) =>
                      k === "status" && f.type === "select" && item[k] && item[k] !== f.default ? (
                        <span key={k} className="ml-2 rounded-full bg-paper-deep px-2 py-0.5 text-xs font-semibold">
                          {f.options.find((o) => o.value === item[k])?.label}
                        </span>
                      ) : null,
                    )}
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-2">
                    <button type="button" className={smallBtn} disabled={i === 0} onClick={() => onChange(move(items, i, i - 1))} aria-label={`Siirrä ylös: ${field.itemLabel} ${i + 1}`}>
                      ↑
                    </button>
                    <button type="button" className={smallBtn} disabled={i === items.length - 1} onClick={() => onChange(move(items, i, i + 1))} aria-label={`Siirrä alas: ${field.itemLabel} ${i + 1}`}>
                      ↓
                    </button>
                    <button type="button" className={smallBtn} onClick={() => onChange(items.filter((_, j) => j !== i))}>
                      Poista
                    </button>
                  </span>
                </div>
                <div className="space-y-4">
                  {Object.entries(field.fields).map(([k, f]) => (
                    <FieldEditor
                      key={k}
                      field={f}
                      path={`${path}.${i}.${k}`}
                      value={item[k]}
                      onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)))}
                      ctx={ctx}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {items.length < (field.max ?? 20) && (
            <button type="button" className={`${smallBtn} mt-3`} onClick={() => onChange([...items, empty()])}>
              + Lisää {field.itemLabel.toLowerCase()}
            </button>
          )}
          <Help text={field.help} id={helpId} />
        </fieldset>
      );
    }
    case "group": {
      const obj = (value as Record<string, unknown>) ?? {};
      const inner = (
        <div className="space-y-5">
          {field.help && <p className="text-sm text-ink-soft">{field.help}</p>}
          {Object.entries(field.fields).map(([k, f]) => (
            <FieldEditor key={k} field={f} path={`${path}.${k}`} value={obj[k]} onChange={(v) => onChange({ ...obj, [k]: v })} ctx={ctx} />
          ))}
        </div>
      );
      if (field.advanced) {
        return (
          <details className="min-w-0 rounded-2xl border border-line bg-white/70 p-4 [overflow-wrap:anywhere] sm:p-5">
            <summary className="cursor-pointer break-words font-semibold">{field.label}</summary>
            <div className="mt-4">{inner}</div>
          </details>
        );
      }
      return (
        <fieldset className="min-w-0 rounded-2xl border border-line bg-white/70 p-4 [overflow-wrap:anywhere] sm:p-5">
          <legend className="break-words px-1 font-semibold">{field.label}</legend>
          {inner}
        </fieldset>
      );
    }
  }
}
