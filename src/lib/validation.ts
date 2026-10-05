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
