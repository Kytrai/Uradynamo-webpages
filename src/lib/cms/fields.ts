import { z } from "zod";
import { VIDEO_REF } from "./video-ref";

/**
 * Content model DSL. One definition per page drives:
 *   * the admin form (labels and help in plain Finnish, no technical terms),
 *   * server-side validation (Zod schema built from the definition),
 *   * TypeScript types for the public page views.
 * Layout lives in components; content only fills named slots, so editing can
 * never break the design.
 */

export type TextField = {
  type: "text";
  label: string;
  help?: string;
  max?: number;
  /** url: https only; link: a site path ("/yhteystiedot") or https. */
  format?: "url" | "link" | "email" | "phone";
};
export type TextareaField = { type: "textarea"; label: string; help?: string; max?: number; rows?: number };
export type RichTextField = { type: "richtext"; label: string; help?: string };
export type ImageField = { type: "image"; label: string; help?: string };
/** Any number of images with optional captions (empty = section hidden). */
export type GalleryField = { type: "gallery"; label: string; help?: string; max?: number };
/** Uploaded videos and YouTube/Vimeo links, each with a title and optional cover image. */
export type VideosField = { type: "videos"; label: string; help?: string; max?: number };
/** One value from a fixed list. A missing or empty stored value falls back to `default`. */
export type SelectField = {
  type: "select";
  label: string;
  help?: string;
  options: readonly { value: string; label: string }[];
  default: string;
};
export type StringListField = { type: "stringList"; label: string; itemLabel: string; help?: string; max?: number };
export type ListField = {
  type: "list";
  label: string;
  itemLabel: string;
  help?: string;
  max?: number;
  fields: Record<string, Field>;
};
export type GroupField = {
  type: "group";
  label: string;
  help?: string;
  /** Shown collapsed (e.g. search-engine settings). */
  advanced?: boolean;
  fields: Record<string, Field>;
};

export type Field = TextField | TextareaField | RichTextField | ImageField | GalleryField | VideosField | SelectField | StringListField | ListField | GroupField;
export type Fields = Record<string, Field>;

export type ValueOf<F> = F extends { type: "select"; options: readonly { value: infer V }[] }
  ? V
  : F extends { type: "text" | "textarea" | "richtext" | "image" }
  ? string
  : F extends { type: "stringList" }
    ? string[]
    : F extends { type: "gallery" }
      ? { image: string; caption: string }[]
    : F extends { type: "videos" }
      ? { video: string; title: string; poster: string }[]
    : F extends { type: "list"; fields: infer S }
      ? { [K in keyof S]: ValueOf<S[K]> }[]
      : F extends { type: "group"; fields: infer S }
        ? { [K in keyof S]: ValueOf<S[K]> }
        : never;

export type ContentOf<S extends Fields> = { [K in keyof S]: ValueOf<S[K]> };

/** Image references: "builtin:<key>" (bundled photo) or "media:<uuid>" (uploaded). */
export const IMAGE_REF = /^(builtin:[a-zA-Z]{1,40}|media:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const noControl = (v: string) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);

function fieldSchema(field: Field, richText: (html: string) => string): z.ZodType {
  switch (field.type) {
    case "text": {
      const base = z
        .string()
        .trim()
        .max(field.max ?? 200)
        .refine((v) => noControl(v) && !/[\r\n]/.test(v), "Kentässä on kiellettyjä merkkejä.");
      if (field.format === "url") {
        return base.refine((v) => v === "" || /^https:\/\/[^\s<>"]+$/.test(v), "Anna osoite muodossa https://…");
      }
      if (field.format === "link") {
        return base.refine(
          (v) => v === "" || /^\/(?!\/)[^\s<>"]*$/.test(v) || /^https:\/\/[^\s<>"]+$/.test(v),
          "Anna polku muodossa /sivu tai osoite muodossa https://…",
        );
      }
      if (field.format === "email") {
        return base.refine((v) => v === "" || z.email().safeParse(v).success, "Tarkista sähköpostiosoite.");
      }
      if (field.format === "phone") {
        return base.refine((v) => v === "" || /^\+?[0-9 ()-]{5,30}$/.test(v), "Tarkista puhelinnumero.");
      }
      return base;
    }
    case "textarea":
      return z.string().trim().max(field.max ?? 2000).refine(noControl, "Kentässä on kiellettyjä merkkejä.");
    case "richtext":
      return z.string().max(30000, "Teksti on liian pitkä.").transform(richText);
    case "image":
      return z.string().refine((v) => v === "" || IMAGE_REF.test(v), "Virheellinen kuva.");
    case "gallery":
      return z
        .array(
          z.object({
            image: z.string().refine((v) => IMAGE_REF.test(v), "Virheellinen kuva."),
            caption: z.string().trim().max(160).refine((v) => noControl(v) && !/[\r\n]/.test(v), "Kuvateksti on virheellinen."),
          }),
        )
        .max(field.max ?? 24);
    case "videos":
      return z
        .array(
          z.object({
            video: z.string().refine((v) => VIDEO_REF.test(v), "Virheellinen video."),
            title: z
              .string()
              .trim()
              .min(1, "Anna videolle nimi.")
              .max(120)
              .refine((v) => noControl(v) && !/[\r\n]/.test(v), "Videon nimi on virheellinen."),
            poster: z.string().refine((v) => v === "" || IMAGE_REF.test(v), "Virheellinen kansikuva."),
          }),
        )
        .max(field.max ?? 6);
    case "select": {
      const values = field.options.map((o) => o.value) as [string, ...string[]];
      // Content stored before the field existed has no value: use the default.
      return z.preprocess((v) => (v === undefined || v === "" ? field.default : v), z.enum(values));
    }
    case "stringList":
      return z.array(z.string().trim().max(200).refine(noControl)).max(field.max ?? 20);
    case "list":
      return z.array(objectSchema(field.fields, richText)).max(field.max ?? 20);
    case "group":
      return objectSchema(field.fields, richText);
  }
}

function objectSchema(fields: Fields, richText: (html: string) => string) {
  return z.object(Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, fieldSchema(f, richText)])));
}

/**
 * Validation schema for a page. `richText` normalises rich-text HTML (the
 * server passes the sanitiser; it must be applied before storing).
 */
export function contentSchema<S extends Fields>(fields: S, richText: (html: string) => string) {
  return objectSchema(fields, richText) as unknown as z.ZodType<ContentOf<S>>;
}

/**
 * Overlays stored content on the defaults, so fields added to a definition
 * later get their default value instead of breaking older stored content.
 */
export function withDefaults<T>(defaults: T, stored: unknown): T {
  // Always returns fresh objects: callers may mutate the result.
  if (Array.isArray(defaults)) {
    if (!Array.isArray(stored)) return structuredClone(defaults) as T;
    // Stored list items keep their own values; fields added to the item shape
    // later get an empty value of the right type (select fields: their default).
    const shape = defaults[0];
    if (!isPlainObject(shape)) return structuredClone(stored) as T;
    return stored.map((item) => (isPlainObject(item) ? withDefaults(blank(shape), item) : item)) as T;
  }
  if (defaults && typeof defaults === "object") {
    const src = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(defaults as Record<string, unknown>)) out[k] = withDefaults(v, src[k]);
    return out as T;
  }
  return (typeof stored === typeof defaults ? stored : defaults) as T;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Same shape as `value` with empty strings and lists (no content of its own). */
function blank(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, blank(v)]));
  return typeof value === "string" ? "" : value;
}

/** Every image reference used in a content object (for "where is this image used"). */
export function collectImageRefs(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    if (IMAGE_REF.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    value.forEach((v) => collectImageRefs(v, out));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectImageRefs(v, out));
  }
  return out;
}
