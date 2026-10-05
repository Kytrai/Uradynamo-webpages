import "server-only";
import { createHash } from "node:crypto";
import type postgres from "postgres";
import type { BookingInput } from "@/lib/validation";
import {
  enqueueEmails,
  findBookingByIdempotencyKey,
  getActiveServiceBySlug,
  insertWebBooking,
  recordBookingEvent,
  type BookingRecord,
} from "./repository";
import { fromMinutes, toMinutes } from "./time";

export type BookingErrorCode =
  | "unknown_service"
  | "slot_taken"
  | "slot_not_open"
  | "idempotency_mismatch";

export class BookingRequestError extends Error {
  constructor(public readonly code: BookingErrorCode) {
    super(code);
    this.name = "BookingRequestError";
  }
}

/** Stable fingerprint of what was requested, to detect key reuse with other data. */
export function bookingRequestHash(input: BookingInput): string {
  const canonical = JSON.stringify([
    input.service,
    input.date,
    fromMinutes(toMinutes(input.time)),
    input.name,
    input.email,
    input.phone ?? null,
    input.notes ?? null,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

export type CreateBookingResult = { booking: BookingRecord; replayed: boolean };

/**
 * Creates a booking atomically and idempotently.
 *
 * In one transaction: take the calendar lock → return the existing booking if
 * this idempotency key was already used → insert (the DB trigger re-validates
 * the slot against canonical data) → enqueue emails → audit event → commit.
 * Emails are sent only after the commit (see outbox.ts); an email failure can
 * never undo a booking.
 */
export async function createBooking(
  sql: postgres.Sql,
  input: BookingInput,
  idempotencyKey: string,
): Promise<CreateBookingResult> {
  const requestHash = bookingRequestHash(input);
  try {
    return await sql.begin(async (tx) => {
      await tx`select public.lock_calendar()`;

      const existing = await findBookingByIdempotencyKey(tx, idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new BookingRequestError("idempotency_mismatch");
        await recordBookingEvent(tx, { bookingId: existing.id, type: "booking.idempotent_replay", actor: "web" });
        return { booking: existing, replayed: true };
      }

      const service = await getActiveServiceBySlug(tx, input.service);
      if (!service) throw new BookingRequestError("unknown_service");

      const booking = await insertWebBooking(tx, {
        serviceId: service.id,
        name: input.name,
        email: input.email,
        phone: input.phone,
        date: input.date,
        startTime: fromMinutes(toMinutes(input.time)),
        notes: input.notes,
        idempotencyKey,
        requestHash,
      });
      await enqueueEmails(tx, booking.id, ["booking_confirmation", "booking_notification"]);
      await recordBookingEvent(tx, {
        bookingId: booking.id,
        type: "booking.created",
        actor: "web",
        detail: { service: service.slug, date: booking.date, start: booking.startTime },
      });
      return { booking, replayed: false };
    });
  } catch (error) {
    throw mapDatabaseError(error);
  }
}

/** Translates database rejections into booking error codes. */
export function mapDatabaseError(error: unknown): unknown {
  if (error instanceof BookingRequestError) return error;
  const e = error as { code?: string; message?: string; constraint_name?: string };
  if (e.code === "23P01") return new BookingRequestError("slot_taken"); // exclusion constraint
  if (e.code === "P0001") {
    if (e.message === "slot_taken") return new BookingRequestError("slot_taken");
    if (e.message === "slot_not_open") return new BookingRequestError("slot_not_open");
    if (e.message === "unknown_service") return new BookingRequestError("unknown_service");
  }
  if (e.code === "23505" && e.constraint_name === "bookings_idempotency_key_key") {
    // Cannot normally happen (the key is checked under the calendar lock).
    return new BookingRequestError("idempotency_mismatch");
  }
  return error;
}

/** True for errors meaning the database could not be reached at all. */
export function isConnectionError(error: unknown): boolean {
  const e = error as { code?: string; errno?: string };
  const code = e?.code ?? e?.errno ?? "";
  return (
    ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "57P01", "57P03", "53300", "08006", "08001", "08004"].includes(code)
  );
}
