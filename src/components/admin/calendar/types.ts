"use client";

export type RangeBooking = {
  id: string; service_name: string; customer_name: string; customer_email: string; customer_phone: string | null;
  notes: string | null; booking_date: string; start_time: string; end_time: string;
  starts_at: number; ends_at: number; status: string;
  series_id: string | null; occurrence_index: number | null; group_id: string | null;
};
export type RangeBlock = { id: string; date: string; start_time: string; end_time: string; reason: string };
export type RangeBlockInstance = { series_id: string; date: string; start_time: string; end_time: string; reason: string };
export type RangeException = { id: string; date: string; kind: string; start_time: string | null; end_time: string | null; reason: string };
export type CalendarData = {
  from: string; to: string; bookings: RangeBooking[];
  oneOffBlocks: RangeBlock[]; blockInstances: RangeBlockInstance[]; availabilityExceptions: RangeException[];
};
export type CalendarService = { id: string; slug: string; name: string; duration_minutes: number; active: number };
export type SelectedEvent =
  | { kind: 'booking'; booking: RangeBooking }
  | { kind: 'oneOffBlock'; block: RangeBlock }
  | { kind: 'blockInstance'; instance: RangeBlockInstance };
export type CreatePrefill = {
  type?: 'booking' | 'block'; name?: string; email?: string; phone?: string;
  date?: string; time?: string; contactId?: string; contactName?: string;
};
