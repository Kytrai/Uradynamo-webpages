/**
 * Cancellation rules (pure; enforced again by the database trigger, which
 * forbids re-activating a cancelled booking).
 *   * Only confirmed/pending bookings can be cancelled.
 *   * Bookings that have already started cannot be cancelled: they are history.
 */
export type CancellableBooking = { status: string; startsAt: Date };

export type CancelCheck = { ok: true } | { ok: false; reason: "already_cancelled" | "not_active" | "in_past" };

export function canCancel(booking: CancellableBooking, now: Date = new Date()): CancelCheck {
  if (booking.status === "cancelled") return { ok: false, reason: "already_cancelled" };
  if (booking.status !== "confirmed" && booking.status !== "pending") return { ok: false, reason: "not_active" };
  if (booking.startsAt.getTime() <= now.getTime()) return { ok: false, reason: "in_past" };
  return { ok: true };
}

export const cancelReasonLabels: Record<Exclude<CancelCheck, { ok: true }>["reason"], string> = {
  already_cancelled: "Varaus on jo peruttu.",
  not_active: "Varausta ei voi perua sen tilan vuoksi.",
  in_past: "Mennyttä varausta ei voi perua.",
};
