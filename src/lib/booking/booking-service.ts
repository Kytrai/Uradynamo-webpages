import "server-only";
import type postgres from "postgres";
import { bookingSettings } from "@/content/booking";
import type { BookingInput } from "@/lib/validation";
import {
  getActiveServiceBySlug,
  insertBooking,
  loadAvailabilityData,
  SlotTakenError,
  type BookableService,
  type BookingRecord,
} from "./repository";
import { computeAvailability, type DayAvailability } from "./slots";
import { addDays, fromMinutes, toMinutes, zonedParts } from "./time";

export { SlotTakenError };

function window(now: Date) {
  const { timeZone, minNoticeHours, maxDaysAhead, slotStepMinutes } = bookingSettings;
  const today = zonedParts(now, timeZone).date;
  const earliest = zonedParts(new Date(now.getTime() + minNoticeHours * 3_600_000), timeZone);
  return { today, earliest, days: maxDaysAhead + 1, lastDate: addDays(today, maxDaysAhead), step: slotStepMinutes };
}

export async function getAvailability(
  sql: postgres.Sql,
  service: BookableService,
  now = new Date(),
  onlyDate?: string,
): Promise<DayAvailability[]> {
  const w = window(now);
  const from = onlyDate ?? w.today;
  const to = onlyDate ?? w.lastDate;
  if (from < w.today || to > w.lastDate) return [];
  const data = await loadAvailabilityData(sql, from, to);
  return computeAvailability({
    serviceId: service.id,
    durationMinutes: service.duration,
    ...data,
    fromDate: from,
    days: onlyDate ? 1 : w.days,
    earliest: w.earliest,
    stepMinutes: w.step,
  });
}

export class BookingRequestError extends Error {
  constructor(
    public readonly code: "unknown_service" | "slot_unavailable",
    message: string,
  ) {
    super(message);
    this.name = "BookingRequestError";
  }
}

/**
 * Creates a booking after re-checking availability on the server. The database
 * exclusion constraint makes the final insert race-safe: if two people submit
 * the same slot at the same moment, exactly one insert succeeds.
 */
export async function createBooking(
  sql: postgres.Sql,
  input: BookingInput,
  now = new Date(),
): Promise<{ booking: BookingRecord; service: BookableService }> {
  const service = await getActiveServiceBySlug(sql, input.service);
  if (!service) throw new BookingRequestError("unknown_service", "Palvelua ei löytynyt.");

  const time = fromMinutes(toMinutes(input.time));
  const [day] = await getAvailability(sql, service, now, input.date);
  if (!day || !day.slots.includes(time)) {
    throw new BookingRequestError("slot_unavailable", "Valitsemasi aika ei ole enää vapaana.");
  }

  try {
    const booking = await insertBooking(sql, {
      serviceId: service.id,
      name: input.name,
      email: input.email,
      phone: input.phone,
      date: input.date,
      startTime: time,
      endTime: fromMinutes(toMinutes(time) + service.duration),
      notes: input.notes,
      status: bookingSettings.defaultStatus,
    });
    return { booking, service };
  } catch (error) {
    if (error instanceof SlotTakenError) {
      throw new BookingRequestError("slot_unavailable", "Valitsemasi aika ehdittiin juuri varata.");
    }
    throw error;
  }
}
