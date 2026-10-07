import { z } from "zod";
import { fi } from "zod/locales";
import { isValidDateString, isValidTimeString } from "./booking/time";

/**
 * Validation shared by the browser (for instant feedback) and the server
 * (authoritative). Never trust the browser copy alone.
 */

z.config(fi());

// Rejects control characters (incl. newlines) in single-line fields.
const singleLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), "Kentässä on kiellettyjä merkkejä.");

export const nameSchema = singleLine(120).pipe(
  z.string().min(2, "Kirjoita nimesi."),
);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Sähköpostiosoite on liian pitkä.")
  .pipe(z.email({ error: "Tarkista sähköpostiosoite." }));

export const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^\+?[0-9 ()-]{5,30}$/.test(v), "Tarkista puhelinnumero.");

export const contactSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  message: z
    .string()
    .trim()
    .min(10, "Kirjoita vähintään muutama sana.")
    .max(4000, "Viesti on liian pitkä (enintään 4000 merkkiä)."),
  topic: z.enum(["koulutus", "ryhma", "yleinen"]).optional().catch(undefined),
});

export type ContactInput = z.infer<typeof contactSchema>;

export const bookingSchema = z.object({
  service: z.string().trim().regex(/^[a-z0-9-]{1,60}$/, "Valitse palvelu."),
  date: z.string().refine(isValidDateString, "Valitse päivä."),
  time: z.string().refine(isValidTimeString, "Valitse aika."),
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  notes: z
    .string()
    .trim()
    .max(1000, "Lisätieto on liian pitkä (enintään 1000 merkkiä).")
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export type BookingInput = z.infer<typeof bookingSchema>;

/** Client-generated key that makes a booking request safe to retry. */
export const idempotencyKeySchema = z.uuid({ error: "invalid_idempotency_key" });

const dateSchema = z.string().refine(isValidDateString, "Valitse päivä.");
const timeSchema = z.string().refine(isValidTimeString, "Valitse aika.");
const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Kellonaika muotoa HH:MM.");
const weekdaySchema = z.number().int().min(1).max(7);
const customerFields = { name: nameSchema, email: emailSchema, phone: phoneSchema };

/** Recurring series: weekly / every N weeks on selected weekdays. */
export const bookingSeriesSchema = z.object({
  service: z.string().trim().regex(/^[a-z0-9-]{1,60}$/, "Valitse palvelu."),
  ...customerFields,
  notes: z.string().trim().max(1000).optional().transform((v) => (v ? v : undefined)),
  startDate: dateSchema,
  time: timeSchema.transform((v) => v.slice(0, 5)),
  intervalWeeks: z.number().int().min(1).max(12).default(1),
  weekdays: z.array(weekdaySchema).min(1).max(7),
  endDate: dateSchema.optional(),
  occurrences: z.number().int().min(2).max(40).optional(),
}).refine((v) => v.endDate !== undefined || v.occurrences !== undefined, {
  message: "Anna joko päättymispäivä tai kertojen määrä.",
  path: ["endDate"],
});

export type BookingSeriesInput = z.infer<typeof bookingSeriesSchema>;

/** Several explicit appointment times booked together as one request. */
/** Most explicit times one booking group may hold (one atomic D1 batch). */
export const MAX_GROUP_SLOTS = 20;

export const bookingGroupSchema = z.object({
  service: z.string().trim().regex(/^[a-z0-9-]{1,60}$/, "Valitse palvelu."),
  ...customerFields,
  notes: z.string().trim().max(1000).optional().transform((v) => (v ? v : undefined)),
  slots: z.array(z.object({ date: dateSchema, time: timeSchema.transform((v) => v.slice(0, 5)) })).min(2).max(MAX_GROUP_SLOTS),
});

export type BookingGroupInput = z.infer<typeof bookingGroupSchema>;

/** Public pre-submit availability check: only the slots, no customer details. */
export const bookingGroupSlotsSchema = bookingGroupSchema.pick({ service: true, slots: true });

/** One-off availability block (owner busy time inside opening hours). */
export const availabilityBlockSchema = z.object({
  date: dateSchema,
  start: hhmmSchema,
  end: hhmmSchema,
  reason: z.string().trim().max(200).default(""),
}).refine((v) => v.end > v.start, { message: "Päättymisajan on oltava alkamisajan jälkeen.", path: ["end"] });

/** Recurring availability block (e.g. lunch every weekday). */
export const availabilityBlockSeriesSchema = z.object({
  weekdays: z.array(weekdaySchema).min(1).max(7),
  start: hhmmSchema,
  end: hhmmSchema,
  validFrom: dateSchema,
  validUntil: dateSchema.optional(),
  reason: z.string().trim().max(200).default(""),
}).refine((v) => v.end > v.start, { message: "Päättymisajan on oltava alkamisajan jälkeen.", path: ["end"] })
  .refine((v) => !v.validUntil || v.validUntil >= v.validFrom, {
    message: "Päättymispäivän on oltava alkamispäivän jälkeen.",
    path: ["validUntil"],
  });

export const seriesCancelSchema = z.object({
  mode: z.enum(["single", "future", "all"]),
  date: dateSchema,
  reason: z.string().trim().max(200).optional(),
});

/** Spam-protection fields sent with every public form. */
export const antiSpamSchema = z.object({
  // Honeypot: hidden from people, bots tend to fill it.
  website: z.string().optional(),
  // Milliseconds the form was open before submitting.
  elapsedMs: z.number().optional(),
});

export const MIN_FORM_FILL_MS = 2500;

export function isLikelyBot(input: z.infer<typeof antiSpamSchema>): boolean {
  if (input.website && input.website.trim() !== "") return true;
  if (typeof input.elapsedMs === "number" && input.elapsedMs < MIN_FORM_FILL_MS) return true;
  return false;
}

/** Flattens zod issues into { field: message } for form display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
